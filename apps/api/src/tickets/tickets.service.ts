import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type {
  LabelItem,
  PermissionKey,
  TicketActivityItem,
  TicketAttachmentItem,
  TicketCommentItem,
  TicketDetail,
  TicketListItem,
  TicketStatusHistoryItem,
  WorkflowStatusItem,
} from '@hey/shared-types';
import {
  toSkipTake,
  type AddTicketLabelInput,
  type AddTicketLinkInput,
  type AddWatcherInput,
  type AssignTicketInput,
  type CreateCommentInput,
  type CreateLabelInput,
  type CreateTicketInput,
  type ListTicketsQuery,
  type TransitionTicketInput,
  type UpdateTicketInput,
} from '@hey/shared-validation';
import { AuditService } from '../audit/audit.service';
import type { AuthContext } from '../auth/auth-context';
import { AppException } from '../common/http/app-exception';
import { Paginated } from '../common/http/paginated';
import type { RequestMeta } from '../common/http/request-context';
import { OrgRefsService } from '../common/tenancy/org-refs.service';
import { PrismaService } from '../prisma/prisma.service';
import { ProjectAccessService } from '../projects/project-access.service';
import {
  ALLOWED_EXTENSIONS,
  ALLOWED_MIMES,
  extensionOf,
  matchesSignature,
} from '../storage/file-signature';
import { StorageService } from '../storage/storage.service';
import { toUserRef, userRefSelect } from '../users/users.mapper';
import { WorkflowsService } from '../workflows/workflows.service';
import { TicketEventsService } from '../events/ticket-events.service';
import { TicketAccessService } from './ticket-access.service';

const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;
const dateOnly = (value: Date | null) => (value ? value.toISOString().slice(0, 10) : null);
const parseDate = (value: string | null | undefined) =>
  value === undefined ? undefined : value === null ? null : new Date(`${value}T00:00:00.000Z`);

const statusSelect = {
  id: true,
  key: true,
  name: true,
  category: true,
  position: true,
  isInitial: true,
} as const;

const listSelect = {
  id: true,
  key: true,
  ticketNumber: true,
  title: true,
  type: true,
  priority: true,
  dueDate: true,
  updatedAt: true,
  status: { select: statusSelect },
  reporter: { select: userRefSelect },
  assignee: { select: userRefSelect },
  labels: { select: { label: { select: { id: true, name: true, color: true } } } },
} as const;

/** The same person creating the same title again within this time gets the first ticket back. */
const DUPLICATE_WINDOW_MS = 30_000;

@Injectable()
export class TicketsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly refs: OrgRefsService,
    private readonly audit: AuditService,
    private readonly projects: ProjectAccessService,
    private readonly tickets: TicketAccessService,
    private readonly workflows: WorkflowsService,
    private readonly storage: StorageService,
    private readonly events: TicketEventsService,
  ) {}

  async list(
    auth: AuthContext,
    projectIdOrKey: string,
    query: ListTicketsQuery,
    orgPermissions: Set<PermissionKey>,
  ): Promise<Paginated<TicketListItem>> {
    const access = await this.projects.requireVisible(auth, projectIdOrKey, orgPermissions);
    this.projects.requirePermission(access, 'tickets.read');
    const where: Prisma.TicketWhereInput = {
      organizationId: auth.organizationId,
      projectId: access.projectId,
      deletedAt: null,
      ...(query.statusId ? { statusId: query.statusId } : {}),
      ...(query.type ? { type: query.type } : {}),
      ...(query.priority ? { priority: query.priority } : {}),
      ...(query.assigneeId ? { assigneeId: query.assigneeId } : {}),
      ...(query.reporterId ? { reporterId: query.reporterId } : {}),
      ...(query.labelId ? { labels: { some: { labelId: query.labelId } } } : {}),
    };
    if (query.q) {
      const matches = await this.prisma.$queryRaw<{ id: string }[]>`
        SELECT id FROM tickets
        WHERE organization_id = ${auth.organizationId}::uuid
          AND project_id = ${access.projectId}::uuid
          AND deleted_at IS NULL
          AND (
            key ILIKE ${`%${query.q}%`}
            OR to_tsvector('english', coalesce(title, '') || ' ' || coalesce(description, ''))
               @@ plainto_tsquery('english', ${query.q})
          )
      `;
      where.id = { in: matches.map((row) => row.id) };
    }
    const orderBy: Prisma.TicketOrderByWithRelationInput[] = [
      { [query.sort.field]: query.sort.direction },
      { id: 'asc' },
    ];
    const [rows, totalItems] = await this.prisma.$transaction([
      this.prisma.ticket.findMany({ where, orderBy, select: listSelect, ...toSkipTake(query) }),
      this.prisma.ticket.count({ where }),
    ]);
    return new Paginated(
      rows.map((row) => this.toListItem(row)),
      { ...query, totalItems },
    );
  }

  async get(
    auth: AuthContext,
    idOrKey: string,
    orgPermissions: Set<PermissionKey>,
  ): Promise<TicketDetail> {
    const access = await this.tickets.requireVisible(auth, idOrKey, orgPermissions);
    await this.prisma.ticketView.upsert({
      where: { userId_ticketId: { userId: auth.userId, ticketId: access.ticketId } },
      update: { viewedAt: new Date() },
      create: {
        organizationId: auth.organizationId,
        userId: auth.userId,
        ticketId: access.ticketId,
      },
    });
    return this.loadDetail(auth, access.ticketId, access);
  }

  async create(
    auth: AuthContext,
    projectIdOrKey: string,
    input: CreateTicketInput,
    orgPermissions: Set<PermissionKey>,
    meta: RequestMeta,
  ): Promise<TicketDetail> {
    const access = await this.projects.requireVisible(auth, projectIdOrKey, orgPermissions);
    this.projects.requirePermission(access, 'tickets.create');
    this.assertWritable(access.status);
    await this.validateRefs(auth.organizationId, access.projectId, input);
    const workflow = await this.workflows.ensureProjectWorkflow(
      auth.organizationId,
      access.projectId,
    );
    const initial = workflow.statuses.find((status) => status.isInitial) ?? workflow.statuses[0];
    if (!initial) throw AppException.conflict('This project has no workflow statuses.');

    const created = await this.prisma.$transaction(async (tx) => {
      // Serialise identical requests (a double click, a retry): the second one
      // waits, sees the first ticket and returns it instead of making a copy.
      const lockKey = `${access.projectId}:${auth.userId}:${input.title.toLowerCase()}`;
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`;
      const duplicate = await tx.ticket.findFirst({
        where: {
          organizationId: auth.organizationId,
          projectId: access.projectId,
          reporterId: auth.userId,
          deletedAt: null,
          createdAt: { gte: new Date(Date.now() - DUPLICATE_WINDOW_MS) },
          title: { equals: input.title, mode: 'insensitive' },
        },
        select: { id: true, key: true },
      });
      if (duplicate) return { ...duplicate, duplicate: true };
      await this.workflows.ensureProjectWorkflow(auth.organizationId, access.projectId, tx);
      const ticketNumber = await this.allocateNumber(tx, access.projectId);
      const key = `${access.key}-${ticketNumber}`;
      const maxRank = await tx.ticket.aggregate({
        where: { projectId: access.projectId },
        _max: { backlogRank: true },
      });
      const ticket = await tx.ticket.create({
        data: {
          organizationId: auth.organizationId,
          projectId: access.projectId,
          ticketNumber,
          key,
          backlogRank: (maxRank._max.backlogRank ?? 0) + 1000,
          title: input.title,
          description: input.description ?? null,
          type: input.type,
          priority: input.priority,
          statusId: initial.id,
          reporterId: auth.userId,
          assigneeId: input.assigneeId ?? null,
          parentId: input.parentId ?? null,
          epicId: input.epicId ?? null,
          componentId: input.componentId ?? null,
          storyPoints: input.storyPoints ?? null,
          estimateMinutes: input.estimateMinutes ?? null,
          dueDate: parseDate(input.dueDate) ?? null,
          acceptanceCriteria: input.acceptanceCriteria ?? null,
          codeReviewUrl: input.codeReviewUrl ?? null,
          blockerReason: input.blockerReason ?? null,
        },
        select: { id: true, key: true },
      });
      if (input.labelIds?.length) {
        await tx.ticketLabel.createMany({
          data: input.labelIds.map((labelId) => ({ ticketId: ticket.id, labelId })),
        });
      }
      await tx.ticketWatcher.create({
        data: {
          organizationId: auth.organizationId,
          ticketId: ticket.id,
          userId: auth.userId,
        },
      });
      await tx.ticketStatusHistory.create({
        data: {
          organizationId: auth.organizationId,
          ticketId: ticket.id,
          toStatusId: initial.id,
          actorUserId: auth.userId,
        },
      });
      await this.record(tx, auth, ticket.id, 'ticket.created', `Created ${ticket.key}`);
      await this.audit.record(
        {
          organizationId: auth.organizationId,
          actorUserId: auth.userId,
          action: 'ticket.created',
          resourceType: 'ticket',
          resourceId: ticket.id,
          meta,
          metadata: { key: ticket.key },
        },
        tx,
      );
      return { ...ticket, duplicate: false };
    });
    const detail = await this.get(auth, created.id, orgPermissions);
    if (created.duplicate) return detail;
    await this.events.ticketChanged({
      organizationId: auth.organizationId,
      actorUserId: auth.userId,
      ticketId: created.id,
      projectId: access.projectId,
      projectKey: access.key,
      ticketKey: created.key,
      eventType: 'ticket.created',
      title: `${created.key} created`,
      body: detail.title,
      notifyUserIds: await this.events.watchersAndAssignee(created.id),
    });
    return detail;
  }

  async update(
    auth: AuthContext,
    idOrKey: string,
    input: UpdateTicketInput,
    orgPermissions: Set<PermissionKey>,
    meta: RequestMeta,
  ): Promise<TicketDetail> {
    const access = await this.tickets.requireVisible(auth, idOrKey, orgPermissions);
    this.projects.requirePermission(access, 'tickets.update');
    this.assertWritable(access.status);
    await this.validateRefs(auth.organizationId, access.projectId, input, access.ticketId);
    await this.prisma.$transaction(async (tx) => {
      await tx.ticket.update({
        where: { id: access.ticketId },
        data: {
          title: input.title,
          description: input.description,
          type: input.type,
          priority: input.priority,
          parentId: input.parentId,
          epicId: input.epicId,
          componentId: input.componentId,
          storyPoints: input.storyPoints,
          estimateMinutes: input.estimateMinutes,
          dueDate: parseDate(input.dueDate),
          acceptanceCriteria: input.acceptanceCriteria,
          codeReviewUrl: input.codeReviewUrl,
          blockerReason: input.blockerReason,
        },
      });
      await this.record(tx, auth, access.ticketId, 'ticket.updated', `Updated ${access.ticketKey}`);
      await this.audit.record(
        {
          organizationId: auth.organizationId,
          actorUserId: auth.userId,
          action: 'ticket.updated',
          resourceType: 'ticket',
          resourceId: access.ticketId,
          meta,
          metadata: { fields: Object.keys(input) },
        },
        tx,
      );
    });
    return this.get(auth, access.ticketId, orgPermissions);
  }

  async assign(
    auth: AuthContext,
    idOrKey: string,
    input: AssignTicketInput,
    orgPermissions: Set<PermissionKey>,
    meta: RequestMeta,
  ): Promise<TicketDetail> {
    const access = await this.tickets.requireVisible(auth, idOrKey, orgPermissions);
    this.projects.requirePermission(access, 'tickets.assign');
    this.assertWritable(access.status);
    if (input.assigneeId) {
      await this.refs.user(auth.organizationId, input.assigneeId, 'assigneeId');
      await this.assertProjectPerson(access.projectId, input.assigneeId, 'assigneeId');
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.ticket.update({
        where: { id: access.ticketId },
        data: { assigneeId: input.assigneeId },
      });
      await this.record(
        tx,
        auth,
        access.ticketId,
        'ticket.assigned',
        input.assigneeId ? `Assigned ${access.ticketKey}` : `Unassigned ${access.ticketKey}`,
      );
      await this.audit.record(
        {
          organizationId: auth.organizationId,
          actorUserId: auth.userId,
          action: 'ticket.assigned',
          resourceType: 'ticket',
          resourceId: access.ticketId,
          meta,
          metadata: { assigneeId: input.assigneeId },
        },
        tx,
      );
    });
    const detail = await this.get(auth, access.ticketId, orgPermissions);
    await this.events.ticketChanged({
      organizationId: auth.organizationId,
      actorUserId: auth.userId,
      ticketId: access.ticketId,
      projectId: access.projectId,
      projectKey: access.key,
      ticketKey: access.ticketKey,
      eventType: 'ticket.assigned',
      title: `${access.ticketKey} assigned`,
      body: input.assigneeId
        ? 'A ticket was assigned to you or someone you watch.'
        : 'A ticket was unassigned.',
      notifyUserIds: await this.events.watchersAndAssignee(access.ticketId),
    });
    return detail;
  }

  async transition(
    auth: AuthContext,
    idOrKey: string,
    input: TransitionTicketInput,
    orgPermissions: Set<PermissionKey>,
    meta: RequestMeta,
  ): Promise<TicketDetail> {
    const access = await this.tickets.requireVisible(auth, idOrKey, orgPermissions);
    this.projects.requirePermission(access, 'tickets.transition');
    this.assertWritable(access.status);
    const ticket = await this.prisma.ticket.findUniqueOrThrow({
      where: { id: access.ticketId },
      include: { status: true },
    });
    const workflow = await this.workflows.ensureProjectWorkflow(
      auth.organizationId,
      access.projectId,
    );
    const transition = workflow.transitions.find(
      (item) => item.fromStatusId === ticket.statusId && item.toStatusId === input.toStatusId,
    );
    if (!transition) {
      throw AppException.validation([
        {
          path: 'toStatusId',
          message: 'That status change is not allowed from the current status',
        },
      ]);
    }
    await this.assertTransitionRoles(auth, access, transition.allowedRoleKeys);
    const next = {
      blockerReason: input.blockerReason ?? ticket.blockerReason,
      acceptanceCriteria: input.acceptanceCriteria ?? ticket.acceptanceCriteria,
      codeReviewUrl: input.codeReviewUrl ?? ticket.codeReviewUrl,
    };
    const target = workflow.statuses.find((status) => status.id === input.toStatusId)!;
    if (target.wipLimit) {
      const inColumn = await this.prisma.ticket.count({
        where: {
          organizationId: auth.organizationId,
          projectId: access.projectId,
          statusId: target.id,
          deletedAt: null,
          id: { not: ticket.id },
        },
      });
      if (inColumn >= target.wipLimit) {
        throw AppException.conflict(`${target.name} is at its WIP limit of ${target.wipLimit}.`);
      }
    }
    if (target.key === 'blocked' && !next.blockerReason) {
      throw AppException.validation([{ path: 'blockerReason', message: 'Enter a blocker reason' }]);
    }
    if (transition.requireAcceptanceCriteria && !next.acceptanceCriteria) {
      throw AppException.validation([
        { path: 'acceptanceCriteria', message: 'Add acceptance criteria before this move' },
      ]);
    }
    if (transition.requireCodeReviewUrl && !next.codeReviewUrl) {
      throw AppException.validation([
        { path: 'codeReviewUrl', message: 'Add a code review link before this move' },
      ]);
    }
    for (const field of transition.requiredFields) {
      const value = (next as Record<string, string | null>)[field] ?? (ticket as never)[field];
      if (!value) {
        throw AppException.validation([
          { path: field, message: 'This field is required for the move' },
        ]);
      }
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.ticket.update({
        where: { id: ticket.id },
        data: {
          statusId: target.id,
          blockerReason: next.blockerReason,
          acceptanceCriteria: next.acceptanceCriteria,
          codeReviewUrl: next.codeReviewUrl,
        },
      });
      await tx.ticketStatusHistory.create({
        data: {
          organizationId: auth.organizationId,
          ticketId: ticket.id,
          fromStatusId: ticket.statusId,
          toStatusId: target.id,
          actorUserId: auth.userId,
        },
      });
      await this.record(
        tx,
        auth,
        ticket.id,
        'ticket.transitioned',
        `Moved ${ticket.key} from ${ticket.status.name} to ${target.name}`,
      );
      await this.audit.record(
        {
          organizationId: auth.organizationId,
          actorUserId: auth.userId,
          action: 'ticket.transitioned',
          resourceType: 'ticket',
          resourceId: ticket.id,
          meta,
          metadata: { from: ticket.status.key, to: target.key },
        },
        tx,
      );
    });
    const detail = await this.get(auth, ticket.id, orgPermissions);
    await this.events.ticketChanged({
      organizationId: auth.organizationId,
      actorUserId: auth.userId,
      ticketId: ticket.id,
      projectId: access.projectId,
      projectKey: access.key,
      ticketKey: ticket.key,
      eventType: 'ticket.transitioned',
      title: `${ticket.key} moved`,
      body: `Moved from ${ticket.status.name} to ${target.name}`,
      notifyUserIds: await this.events.watchersAndAssignee(ticket.id),
    });
    return detail;
  }

  async remove(
    auth: AuthContext,
    idOrKey: string,
    orgPermissions: Set<PermissionKey>,
    meta: RequestMeta,
  ): Promise<void> {
    const access = await this.tickets.requireVisible(auth, idOrKey, orgPermissions);
    this.projects.requirePermission(access, 'tickets.delete');
    this.assertWritable(access.status);
    await this.prisma.$transaction(async (tx) => {
      await tx.ticket.update({ where: { id: access.ticketId }, data: { deletedAt: new Date() } });
      await this.audit.record(
        {
          organizationId: auth.organizationId,
          actorUserId: auth.userId,
          action: 'ticket.deleted',
          resourceType: 'ticket',
          resourceId: access.ticketId,
          meta,
          metadata: { key: access.ticketKey },
        },
        tx,
      );
    });
  }

  async comments(auth: AuthContext, idOrKey: string, orgPermissions: Set<PermissionKey>) {
    const access = await this.tickets.requireVisible(auth, idOrKey, orgPermissions);
    const rows = await this.prisma.ticketComment.findMany({
      where: { ticketId: access.ticketId, deletedAt: null },
      orderBy: { createdAt: 'asc' },
      include: {
        author: { select: userRefSelect },
        mentions: true,
      },
    });
    const mentionIds = [...new Set(rows.flatMap((row) => row.mentions.map((item) => item.userId)))];
    const users = mentionIds.length
      ? await this.prisma.user.findMany({
          where: { id: { in: mentionIds } },
          select: userRefSelect,
        })
      : [];
    const byId = new Map(users.map((user) => [user.id, toUserRef(user)]));
    return rows.map((row): TicketCommentItem => ({
      id: row.id,
      body: row.body,
      author: toUserRef(row.author),
      parentId: row.parentId,
      mentions: row.mentions
        .map((item) => byId.get(item.userId))
        .filter((item) => item !== undefined),
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    }));
  }

  async addComment(
    auth: AuthContext,
    idOrKey: string,
    input: CreateCommentInput,
    orgPermissions: Set<PermissionKey>,
  ): Promise<TicketCommentItem[]> {
    const access = await this.tickets.requireVisible(auth, idOrKey, orgPermissions);
    this.projects.requirePermission(access, 'tickets.update');
    this.assertWritable(access.status);
    if (input.parentId) {
      const parent = await this.prisma.ticketComment.findFirst({
        where: { id: input.parentId, ticketId: access.ticketId, deletedAt: null },
      });
      if (!parent)
        throw AppException.validation([
          { path: 'parentId', message: 'Choose a comment on this ticket' },
        ]);
    }
    const mentionIds = await this.resolveMentions(auth.organizationId, input.body);
    await this.prisma.$transaction(async (tx) => {
      const comment = await tx.ticketComment.create({
        data: {
          organizationId: auth.organizationId,
          ticketId: access.ticketId,
          authorId: auth.userId,
          parentId: input.parentId ?? null,
          body: input.body,
        },
      });
      if (mentionIds.length) {
        await tx.ticketCommentMention.createMany({
          data: mentionIds.map((userId) => ({ commentId: comment.id, userId })),
        });
      }
      await this.record(
        tx,
        auth,
        access.ticketId,
        'ticket.commented',
        `Commented on ${access.ticketKey}`,
      );
    });
    await this.events.ticketChanged({
      organizationId: auth.organizationId,
      actorUserId: auth.userId,
      ticketId: access.ticketId,
      projectId: access.projectId,
      projectKey: access.key,
      ticketKey: access.ticketKey,
      eventType: 'ticket.commented',
      title: `Comment on ${access.ticketKey}`,
      body: input.body.slice(0, 200),
      notifyUserIds: [...(await this.events.watchersAndAssignee(access.ticketId)), ...mentionIds],
    });
    return this.comments(auth, access.ticketId, orgPermissions);
  }

  async activity(
    auth: AuthContext,
    idOrKey: string,
    orgPermissions: Set<PermissionKey>,
  ): Promise<TicketActivityItem[]> {
    const access = await this.tickets.requireVisible(auth, idOrKey, orgPermissions);
    const rows = await this.prisma.ticketActivity.findMany({
      where: { ticketId: access.ticketId },
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: { actor: { select: userRefSelect } },
    });
    return rows.map((row) => ({
      id: row.id,
      action: row.action,
      summary: row.summary,
      actor: row.actor ? toUserRef(row.actor) : null,
      createdAt: row.createdAt.toISOString(),
    }));
  }

  async history(
    auth: AuthContext,
    idOrKey: string,
    orgPermissions: Set<PermissionKey>,
  ): Promise<TicketStatusHistoryItem[]> {
    const access = await this.tickets.requireVisible(auth, idOrKey, orgPermissions);
    const rows = await this.prisma.ticketStatusHistory.findMany({
      where: { ticketId: access.ticketId },
      orderBy: { createdAt: 'asc' },
      include: {
        fromStatus: { select: statusSelect },
        toStatus: { select: statusSelect },
        actor: { select: userRefSelect },
      },
    });
    return rows.map((row) => ({
      id: row.id,
      fromStatus: row.fromStatus,
      toStatus: row.toStatus,
      actor: row.actor ? toUserRef(row.actor) : null,
      createdAt: row.createdAt.toISOString(),
    }));
  }

  async labels(auth: AuthContext, projectIdOrKey: string, orgPermissions: Set<PermissionKey>) {
    const access = await this.projects.requireVisible(auth, projectIdOrKey, orgPermissions);
    this.projects.requirePermission(access, 'tickets.read');
    return this.prisma.label.findMany({
      where: { projectId: access.projectId },
      orderBy: { name: 'asc' },
      select: { id: true, name: true, color: true },
    });
  }

  async createLabel(
    auth: AuthContext,
    projectIdOrKey: string,
    input: CreateLabelInput,
    orgPermissions: Set<PermissionKey>,
  ): Promise<LabelItem> {
    const access = await this.projects.requireVisible(auth, projectIdOrKey, orgPermissions);
    this.projects.requirePermission(access, 'tickets.manage_fields');
    this.assertWritable(access.status);
    try {
      return await this.prisma.label.create({
        data: {
          organizationId: auth.organizationId,
          projectId: access.projectId,
          name: input.name,
          color: input.color,
        },
        select: { id: true, name: true, color: true },
      });
    } catch {
      throw AppException.conflict('A label with this name already exists.');
    }
  }

  async addLabel(
    auth: AuthContext,
    idOrKey: string,
    input: AddTicketLabelInput,
    orgPermissions: Set<PermissionKey>,
  ): Promise<TicketDetail> {
    const access = await this.tickets.requireVisible(auth, idOrKey, orgPermissions);
    this.projects.requirePermission(access, 'tickets.update');
    const label = await this.prisma.label.findFirst({
      where: { id: input.labelId, projectId: access.projectId },
    });
    if (!label)
      throw AppException.validation([{ path: 'labelId', message: 'Choose a project label' }]);
    await this.prisma.ticketLabel.upsert({
      where: { ticketId_labelId: { ticketId: access.ticketId, labelId: label.id } },
      update: {},
      create: { ticketId: access.ticketId, labelId: label.id },
    });
    return this.get(auth, access.ticketId, orgPermissions);
  }

  async addWatcher(
    auth: AuthContext,
    idOrKey: string,
    input: AddWatcherInput,
    orgPermissions: Set<PermissionKey>,
  ): Promise<TicketDetail> {
    const access = await this.tickets.requireVisible(auth, idOrKey, orgPermissions);
    if (input.userId !== auth.userId) this.projects.requirePermission(access, 'tickets.update');
    await this.refs.user(auth.organizationId, input.userId, 'userId');
    await this.prisma.ticketWatcher.upsert({
      where: { ticketId_userId: { ticketId: access.ticketId, userId: input.userId } },
      update: {},
      create: {
        organizationId: auth.organizationId,
        ticketId: access.ticketId,
        userId: input.userId,
      },
    });
    return this.get(auth, access.ticketId, orgPermissions);
  }

  async removeWatcher(
    auth: AuthContext,
    idOrKey: string,
    userId: string,
    orgPermissions: Set<PermissionKey>,
  ): Promise<TicketDetail> {
    const access = await this.tickets.requireVisible(auth, idOrKey, orgPermissions);
    if (userId !== auth.userId) this.projects.requirePermission(access, 'tickets.update');
    await this.prisma.ticketWatcher.deleteMany({
      where: { ticketId: access.ticketId, userId },
    });
    return this.get(auth, access.ticketId, orgPermissions);
  }

  async addLink(
    auth: AuthContext,
    idOrKey: string,
    input: AddTicketLinkInput,
    orgPermissions: Set<PermissionKey>,
  ): Promise<TicketDetail> {
    const access = await this.tickets.requireVisible(auth, idOrKey, orgPermissions);
    this.projects.requirePermission(access, 'tickets.update');
    if (input.targetTicketId === access.ticketId) {
      throw AppException.validation([
        { path: 'targetTicketId', message: 'A ticket cannot link to itself' },
      ]);
    }
    const target = await this.prisma.ticket.findFirst({
      where: {
        id: input.targetTicketId,
        organizationId: auth.organizationId,
        projectId: access.projectId,
        deletedAt: null,
      },
    });
    if (!target)
      throw AppException.validation([
        { path: 'targetTicketId', message: 'Choose a ticket in this project' },
      ]);
    await this.prisma.ticketLink.create({
      data: {
        organizationId: auth.organizationId,
        sourceTicketId: access.ticketId,
        targetTicketId: target.id,
        type: input.type,
      },
    });
    return this.get(auth, access.ticketId, orgPermissions);
  }

  async addAttachment(
    auth: AuthContext,
    idOrKey: string,
    file: Express.Multer.File | undefined,
    orgPermissions: Set<PermissionKey>,
  ): Promise<TicketAttachmentItem[]> {
    const access = await this.tickets.requireVisible(auth, idOrKey, orgPermissions);
    this.projects.requirePermission(access, 'tickets.update');
    this.assertWritable(access.status);
    if (!file) throw AppException.validation([{ path: 'file', message: 'Choose a file' }]);
    if (file.size > MAX_ATTACHMENT_BYTES) {
      throw AppException.validation([{ path: 'file', message: 'Files must be 10 MB or smaller' }]);
    }
    const ext = extensionOf(file.originalname);
    if (!ALLOWED_EXTENSIONS.has(ext) || !ALLOWED_MIMES.has(file.mimetype)) {
      throw AppException.validation([{ path: 'file', message: 'That file type is not allowed' }]);
    }
    if (!matchesSignature(file.mimetype, file.buffer)) {
      throw AppException.validation([
        { path: 'file', message: 'The file contents do not match its type' },
      ]);
    }
    const storageKey = await this.storage.put(auth.organizationId, file.buffer, file.mimetype);
    await this.prisma.$transaction(async (tx) => {
      const asset = await tx.fileAsset.create({
        data: {
          organizationId: auth.organizationId,
          uploadedById: auth.userId,
          storageKey,
          originalName: file.originalname.slice(0, 255),
          mimeType: file.mimetype,
          sizeBytes: file.size,
        },
      });
      await tx.ticketAttachment.create({
        data: {
          organizationId: auth.organizationId,
          ticketId: access.ticketId,
          fileId: asset.id,
        },
      });
      await this.record(
        tx,
        auth,
        access.ticketId,
        'ticket.attached',
        `Attached ${asset.originalName} to ${access.ticketKey}`,
      );
    });
    return this.listAttachments(access.ticketId);
  }

  async attachments(auth: AuthContext, idOrKey: string, orgPermissions: Set<PermissionKey>) {
    const access = await this.tickets.requireVisible(auth, idOrKey, orgPermissions);
    return this.listAttachments(access.ticketId);
  }

  async download(
    auth: AuthContext,
    idOrKey: string,
    attachmentId: string,
    orgPermissions: Set<PermissionKey>,
  ) {
    const access = await this.tickets.requireVisible(auth, idOrKey, orgPermissions);
    const attachment = await this.prisma.ticketAttachment.findFirst({
      where: { id: attachmentId, ticketId: access.ticketId },
      include: { file: true },
    });
    if (!attachment) throw AppException.notFound('Attachment not found.');
    return this.storage.signedGetUrl(attachment.file.storageKey, attachment.file.originalName);
  }

  private async loadDetail(
    auth: AuthContext,
    ticketId: string,
    access: { permissions: Set<PermissionKey>; projectId: string },
  ): Promise<TicketDetail> {
    const row = await this.prisma.ticket.findFirst({
      where: { id: ticketId, deletedAt: null },
      include: {
        status: { select: statusSelect },
        reporter: { select: userRefSelect },
        assignee: { select: userRefSelect },
        labels: { select: { label: { select: { id: true, name: true, color: true } } } },
        project: { select: { id: true, key: true, name: true } },
        parent: { select: { id: true, key: true, title: true } },
        epic: { select: { id: true, key: true, title: true } },
        component: { select: { id: true, name: true } },
        watchers: { include: { user: { select: userRefSelect } } },
        outboundLinks: {
          include: { target: { select: { id: true, key: true, title: true } } },
        },
        children: {
          where: { deletedAt: null },
          select: { id: true, key: true, title: true },
        },
      },
    });
    if (!row) throw AppException.notFound('Ticket not found.');
    const workflow = await this.workflows.ensureProjectWorkflow(
      auth.organizationId,
      access.projectId,
    );
    const roleKeys = await this.callerRoleKeys(auth, access.projectId);
    const availableTransitions = workflow.transitions
      .filter((item) => item.fromStatusId === row.statusId)
      .filter(
        (item) =>
          item.allowedRoleKeys.length === 0 ||
          item.allowedRoleKeys.some((key) => roleKeys.has(key)) ||
          access.permissions.has('tickets.manage_fields'),
      )
      .map((item) => ({
        id: item.id,
        name: item.name,
        fromStatusId: item.fromStatusId,
        toStatusId: item.toStatusId,
        allowedRoleKeys: item.allowedRoleKeys,
        requiredFields: item.requiredFields,
        requireAcceptanceCriteria: item.requireAcceptanceCriteria,
        requireCodeReviewUrl: item.requireCodeReviewUrl,
      }));
    return {
      ...this.toListItem(row),
      project: row.project,
      description: row.description,
      parent: row.parent,
      epic: row.epic,
      component: row.component,
      storyPoints: row.storyPoints?.toString() ?? null,
      estimateMinutes: row.estimateMinutes,
      acceptanceCriteria: row.acceptanceCriteria,
      codeReviewUrl: row.codeReviewUrl,
      blockerReason: row.blockerReason,
      watchers: row.watchers.map((watcher) => toUserRef(watcher.user)),
      links: row.outboundLinks.map((link) => ({
        id: link.id,
        type: link.type,
        ticket: link.target,
      })),
      children: row.children,
      availableTransitions,
      permissions: [...access.permissions],
      createdAt: row.createdAt.toISOString(),
    };
  }

  private toListItem(row: {
    id: string;
    key: string;
    ticketNumber: number;
    title: string;
    type: TicketListItem['type'];
    priority: TicketListItem['priority'];
    dueDate: Date | null;
    updatedAt: Date;
    status: WorkflowStatusItem;
    reporter: { id: string; name: string; email: string; avatarUrl: string | null };
    assignee: { id: string; name: string; email: string; avatarUrl: string | null } | null;
    labels: { label: LabelItem }[];
  }): TicketListItem {
    return {
      id: row.id,
      key: row.key,
      ticketNumber: row.ticketNumber,
      title: row.title,
      type: row.type,
      priority: row.priority,
      status: row.status,
      reporter: toUserRef(row.reporter),
      assignee: row.assignee ? toUserRef(row.assignee) : null,
      dueDate: dateOnly(row.dueDate),
      labels: row.labels.map((item) => item.label),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  private async allocateNumber(tx: Prisma.TransactionClient, projectId: string): Promise<number> {
    // Skip any number already stored on a ticket so a lagging counter cannot
    // reissue HEY-101 after seed data or a partial restore (ADR 005).
    const rows = await tx.$queryRaw<{ issued: number }[]>`
      UPDATE project_ticket_counters AS counters
      SET next_number = GREATEST(
        counters.next_number,
        COALESCE(
          (SELECT MAX(tickets.ticket_number) FROM tickets WHERE tickets.project_id = counters.project_id),
          100
        ) + 1
      ) + 1
      WHERE counters.project_id = ${projectId}::uuid
      RETURNING next_number - 1 AS issued
    `;
    const issued = rows[0]?.issued;
    if (issued === undefined)
      throw AppException.conflict('Ticket numbering is not ready for this project.');
    return issued;
  }

  private async validateRefs(
    organizationId: string,
    projectId: string,
    input: Partial<CreateTicketInput>,
    ticketId?: string,
  ) {
    if (input.assigneeId) {
      await this.refs.user(organizationId, input.assigneeId, 'assigneeId');
      await this.assertProjectPerson(projectId, input.assigneeId, 'assigneeId');
    }
    if (input.componentId) {
      const component = await this.prisma.projectComponent.findFirst({
        where: { id: input.componentId, projectId },
      });
      if (!component) {
        throw AppException.validation([
          { path: 'componentId', message: 'Choose a project component' },
        ]);
      }
    }
    if (input.parentId) {
      await this.assertRelatedTicket(organizationId, projectId, input.parentId, 'parentId');
      if (ticketId) await this.assertNoCycle(ticketId, input.parentId);
    }
    if (input.epicId) {
      const epic = await this.assertRelatedTicket(
        organizationId,
        projectId,
        input.epicId,
        'epicId',
      );
      if (epic.type !== 'EPIC') {
        throw AppException.validation([{ path: 'epicId', message: 'Choose an epic' }]);
      }
    }
    if (input.labelIds?.length) {
      const count = await this.prisma.label.count({
        where: { projectId, id: { in: input.labelIds } },
      });
      if (count !== input.labelIds.length) {
        throw AppException.validation([
          { path: 'labelIds', message: 'Choose labels from this project' },
        ]);
      }
    }
  }

  private async assertRelatedTicket(
    organizationId: string,
    projectId: string,
    ticketId: string,
    path: string,
  ) {
    const ticket = await this.prisma.ticket.findFirst({
      where: { id: ticketId, organizationId, projectId, deletedAt: null },
    });
    if (!ticket)
      throw AppException.validation([{ path, message: 'Choose a ticket in this project' }]);
    return ticket;
  }

  private async assertNoCycle(ticketId: string, parentId: string) {
    let current: string | null = parentId;
    const seen = new Set<string>([ticketId]);
    while (current) {
      if (seen.has(current)) {
        throw AppException.validation([
          { path: 'parentId', message: 'Parent tickets cannot form a loop' },
        ]);
      }
      seen.add(current);
      const row: { parentId: string | null } | null = await this.prisma.ticket.findUnique({
        where: { id: current },
        select: { parentId: true },
      });
      current = row?.parentId ?? null;
    }
  }

  private async assertProjectPerson(projectId: string, userId: string, path: string) {
    const member = await this.prisma.projectMember.findUnique({
      where: { projectId_userId: { projectId, userId } },
    });
    if (!member) {
      throw AppException.validation([{ path, message: 'Choose a project member' }]);
    }
  }

  private async assertTransitionRoles(
    auth: AuthContext,
    access: { orgWide: boolean; projectId: string },
    allowedRoleKeys: string[],
  ) {
    if (allowedRoleKeys.length === 0 || access.orgWide) return;
    const keys = await this.callerRoleKeys(auth, access.projectId);
    if (!allowedRoleKeys.some((key) => keys.has(key))) throw AppException.forbidden();
  }

  private async callerRoleKeys(auth: AuthContext, projectId: string) {
    const [orgKeys, membership] = await Promise.all([
      this.projects.roleKeys(auth),
      this.prisma.projectMember.findUnique({
        where: { projectId_userId: { projectId, userId: auth.userId } },
        select: { role: { select: { key: true } } },
      }),
    ]);
    return new Set([...orgKeys, ...(membership ? [membership.role.key] : [])]);
  }

  private async resolveMentions(organizationId: string, body: string) {
    const emails = [...body.matchAll(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi)].map((match) =>
      match[0].toLowerCase(),
    );
    const handles = [...body.matchAll(/@([a-z0-9._-]+)/gi)].map((match) => match[1]!.toLowerCase());
    if (emails.length === 0 && handles.length === 0) return [];
    const users = await this.prisma.user.findMany({
      where: {
        organizationId,
        deletedAt: null,
        OR: [
          ...(emails.length ? [{ email: { in: emails } }] : []),
          ...handles.map((handle) => ({ email: { startsWith: `${handle}@` } })),
        ],
      },
      select: { id: true },
    });
    return users.map((user) => user.id);
  }

  private async listAttachments(ticketId: string): Promise<TicketAttachmentItem[]> {
    const rows = await this.prisma.ticketAttachment.findMany({
      where: { ticketId },
      orderBy: { createdAt: 'desc' },
      include: { file: { include: { uploadedBy: { select: userRefSelect } } } },
    });
    return rows.map((row) => ({
      id: row.id,
      originalName: row.file.originalName,
      mimeType: row.file.mimeType,
      sizeBytes: row.file.sizeBytes,
      uploadedBy: toUserRef(row.file.uploadedBy),
      createdAt: row.createdAt.toISOString(),
    }));
  }

  private async record(
    tx: Prisma.TransactionClient,
    auth: AuthContext,
    ticketId: string,
    action: string,
    summary: string,
  ) {
    await tx.ticketActivity.create({
      data: {
        organizationId: auth.organizationId,
        ticketId,
        actorUserId: auth.userId,
        action,
        summary,
      },
    });
  }

  private assertWritable(status: string) {
    if (status === 'ARCHIVED')
      throw AppException.conflict('Restore the project before changing tickets.');
  }
}
