import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type {
  BacklogProjectSummary,
  BacklogTicketItem,
  BoardDetail,
  BoardTicketItem,
  PermissionKey,
  SprintCapacity,
  SprintDetail,
  SprintListItem,
  SprintMetrics,
  SprintScopeEventItem,
  SprintReport,
  WorkflowTransitionItem,
} from '@hey/shared-types';
import type {
  AddSprintTicketsInput,
  CompleteSprintInput,
  CreateSprintInput,
  ListBacklogQuery,
  ListBoardQuery,
  ListSprintsQuery,
  MoveBacklogTicketsInput,
  ReorderBacklogInput,
  ReorderSprintTicketsInput,
  UpdateSprintInput,
} from '@hey/shared-validation';
import { AuditService } from '../audit/audit.service';
import type { AuthContext } from '../auth/auth-context';
import { countWorkingDays, minutesBetween } from '../common/dates';
import { AppException } from '../common/http/app-exception';
import type { RequestMeta } from '../common/http/request-context';
import { PrismaService } from '../prisma/prisma.service';
import { ProjectAccessService } from '../projects/project-access.service';
import { toUserRef, userRefSelect } from '../users/users.mapper';

const RANK_STEP = 1000;
const dateOnly = (value: Date | null) => (value ? value.toISOString().slice(0, 10) : null);
const parseDate = (value: string | null | undefined) =>
  value === undefined ? undefined : value === null ? null : new Date(`${value}T00:00:00.000Z`);
const points = (value: Prisma.Decimal | number | null | undefined) =>
  value == null ? '0' : value.toString();

const statusSelect = {
  id: true,
  key: true,
  name: true,
  category: true,
  position: true,
  isInitial: true,
} as const;

const backlogSelect = {
  id: true,
  key: true,
  ticketNumber: true,
  title: true,
  type: true,
  priority: true,
  dueDate: true,
  updatedAt: true,
  storyPoints: true,
  estimateMinutes: true,
  backlogRank: true,
  status: { select: statusSelect },
  reporter: { select: userRefSelect },
  assignee: { select: userRefSelect },
  epic: { select: { id: true, key: true, title: true } },
  labels: { select: { label: { select: { id: true, name: true, color: true } } } },
} as const;

@Injectable()
export class ScrumService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly projects: ProjectAccessService,
  ) {}

  async overview(
    auth: AuthContext,
    orgPermissions: Set<PermissionKey>,
  ): Promise<BacklogProjectSummary[]> {
    const where = await this.projects.visibleProjectsWhere(auth, orgPermissions);
    const projects = await this.prisma.project.findMany({
      where: { ...where, status: { not: 'ARCHIVED' } },
      select: { id: true, key: true, name: true },
      orderBy: { key: 'asc' },
    });
    const summaries: BacklogProjectSummary[] = [];
    for (const project of projects) {
      const [backlogCount, active] = await Promise.all([
        this.prisma.ticket.count({
          where: this.backlogWhere(auth.organizationId, project.id, { includeDone: false }),
        }),
        this.prisma.sprint.findFirst({
          where: { projectId: project.id, status: 'ACTIVE' },
          select: { id: true, name: true },
        }),
      ]);
      summaries.push({
        id: project.id,
        key: project.key,
        name: project.name,
        backlogCount,
        activeSprint: active,
      });
    }
    return summaries;
  }

  async board(
    auth: AuthContext,
    projectIdOrKey: string,
    query: ListBoardQuery,
    orgPermissions: Set<PermissionKey>,
  ): Promise<BoardDetail> {
    const access = await this.projects.requireVisible(auth, projectIdOrKey, orgPermissions);
    this.projects.requirePermission(access, 'tickets.read');
    const project = await this.prisma.project.findUniqueOrThrow({
      where: { id: access.projectId },
      select: { id: true, key: true, name: true },
    });
    const workflow = await this.prisma.workflowDefinition.findUnique({
      where: { projectId: access.projectId },
      include: {
        statuses: { orderBy: { position: 'asc' } },
        transitions: true,
      },
    });
    if (!workflow) throw AppException.conflict('This project has no workflow.');

    const where: Prisma.TicketWhereInput = {
      organizationId: auth.organizationId,
      projectId: access.projectId,
      deletedAt: null,
    };
    if (query.q) {
      where.OR = [
        { key: { contains: query.q, mode: 'insensitive' } },
        { title: { contains: query.q, mode: 'insensitive' } },
      ];
    }
    if (query.type) where.type = query.type;
    if (query.priority) where.priority = query.priority;
    if (query.assigneeId) where.assigneeId = query.assigneeId;
    if (query.labelId) where.labels = { some: { labelId: query.labelId } };

    const rows = await this.prisma.ticket.findMany({
      where,
      orderBy: [{ backlogRank: 'asc' }, { ticketNumber: 'asc' }],
      select: backlogSelect,
    });
    const transitions = workflow.transitions.map((item): WorkflowTransitionItem => ({
      id: item.id,
      name: item.name,
      fromStatusId: item.fromStatusId,
      toStatusId: item.toStatusId,
      allowedRoleKeys: item.allowedRoleKeys,
      requiredFields: item.requiredFields,
      requireAcceptanceCriteria: item.requireAcceptanceCriteria,
      requireCodeReviewUrl: item.requireCodeReviewUrl,
    }));
    const tickets = rows.map((row) => this.toBoardItem(row, transitions));
    const labels = await this.prisma.label.findMany({
      where: { organizationId: auth.organizationId, projectId: access.projectId },
      orderBy: { name: 'asc' },
      select: { id: true, name: true, color: true },
    });
    const assigneeMap = new Map<string, NonNullable<BoardTicketItem['assignee']>>();
    for (const ticket of tickets) {
      if (ticket.assignee) assigneeMap.set(ticket.assignee.id, ticket.assignee);
    }

    const columns = workflow.statuses.map((status) => {
      const columnTickets = tickets.filter((ticket) => ticket.status.id === status.id);
      return {
        status: {
          id: status.id,
          key: status.key,
          name: status.name,
          category: status.category,
          position: status.position,
          isInitial: status.isInitial,
          wipLimit: status.wipLimit,
        },
        tickets: columnTickets,
        wipLimit: status.wipLimit,
        overWip: status.wipLimit != null && columnTickets.length > status.wipLimit,
      };
    });
    const swimlane = query.swimlane ?? 'none';
    const groups = new Map<string, { id: string; name: string; ticketIds: Set<string> }>();
    if (swimlane === 'none') {
      groups.set('all', {
        id: 'all',
        name: 'All tickets',
        ticketIds: new Set(tickets.map((ticket) => ticket.id)),
      });
    } else {
      for (const row of rows) {
        const id =
          swimlane === 'assignee'
            ? (row.assignee?.id ?? 'unassigned')
            : (row.epic?.id ?? 'no-epic');
        const name =
          swimlane === 'assignee'
            ? (row.assignee?.name ?? 'Unassigned')
            : (row.epic?.title ?? 'No epic');
        const group = groups.get(id) ?? { id, name, ticketIds: new Set<string>() };
        group.ticketIds.add(row.id);
        groups.set(id, group);
      }
    }

    return {
      project,
      columns,
      swimlane,
      swimlanes: [...groups.values()].map((group) => ({
        id: group.id,
        name: group.name,
        columns: columns.map((column) => ({
          ...column,
          tickets: column.tickets.filter((ticket) => group.ticketIds.has(ticket.id)),
        })),
      })),
      labels,
      assignees: [...assigneeMap.values()],
      permissions: [...access.permissions],
      transitions,
    };
  }

  async backlog(
    auth: AuthContext,
    projectIdOrKey: string,
    query: ListBacklogQuery,
    orgPermissions: Set<PermissionKey>,
  ): Promise<BacklogTicketItem[]> {
    const access = await this.projects.requireVisible(auth, projectIdOrKey, orgPermissions);
    this.projects.requirePermission(access, 'tickets.read');
    const where = this.backlogWhere(auth.organizationId, access.projectId, query);
    if (query.q) {
      where.OR = [
        { key: { contains: query.q, mode: 'insensitive' } },
        { title: { contains: query.q, mode: 'insensitive' } },
      ];
    }
    const rows = await this.prisma.ticket.findMany({
      where,
      orderBy: [{ backlogRank: 'asc' }, { ticketNumber: 'asc' }],
      select: backlogSelect,
    });
    return rows.map((row) => this.toBacklogItem(row));
  }

  async reorderBacklog(
    auth: AuthContext,
    projectIdOrKey: string,
    input: ReorderBacklogInput,
    orgPermissions: Set<PermissionKey>,
    meta: RequestMeta,
  ): Promise<BacklogTicketItem[]> {
    const access = await this.requireManage(auth, projectIdOrKey, orgPermissions);
    const tickets = await this.prisma.ticket.findMany({
      where: {
        organizationId: auth.organizationId,
        projectId: access.projectId,
        deletedAt: null,
        id: { in: input.ticketIds },
      },
      select: { id: true },
    });
    if (tickets.length !== input.ticketIds.length) {
      throw AppException.validation([
        { path: 'ticketIds', message: 'Every ticket must belong to this project' },
      ]);
    }
    await this.prisma.$transaction(async (tx) => {
      for (const [index, ticketId] of input.ticketIds.entries()) {
        await tx.ticket.update({
          where: { id: ticketId },
          data: { backlogRank: (index + 1) * RANK_STEP },
        });
      }
      await this.audit.record(
        {
          organizationId: auth.organizationId,
          actorUserId: auth.userId,
          action: 'backlog.reordered',
          resourceType: 'project',
          resourceId: access.projectId,
          meta,
          metadata: { count: input.ticketIds.length },
        },
        tx,
      );
    });
    return this.backlog(auth, access.projectId, { includeDone: false }, orgPermissions);
  }

  async moveToSprint(
    auth: AuthContext,
    projectIdOrKey: string,
    input: MoveBacklogTicketsInput,
    orgPermissions: Set<PermissionKey>,
    meta: RequestMeta,
  ): Promise<SprintDetail> {
    const access = await this.requireManage(auth, projectIdOrKey, orgPermissions);
    const sprint = await this.requireSprint(auth, input.sprintId);
    if (sprint.projectId !== access.projectId) throw AppException.notFound('Sprint not found.');
    await this.addTickets(auth, sprint.id, { ticketIds: input.ticketIds }, orgPermissions, meta);
    return this.getSprint(auth, sprint.id, orgPermissions);
  }

  async listSprints(
    auth: AuthContext,
    projectIdOrKey: string,
    query: ListSprintsQuery,
    orgPermissions: Set<PermissionKey>,
  ): Promise<SprintListItem[]> {
    const access = await this.projects.requireVisible(auth, projectIdOrKey, orgPermissions);
    this.projects.requirePermission(access, 'tickets.read');
    const rows = await this.prisma.sprint.findMany({
      where: {
        organizationId: auth.organizationId,
        projectId: access.projectId,
        ...(query.status ? { status: query.status } : {}),
      },
      include: this.sprintListInclude(),
      orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
    });
    return rows.map((row) => this.toSprintListItem(row));
  }

  async listVisibleSprints(
    auth: AuthContext,
    query: ListSprintsQuery,
    orgPermissions: Set<PermissionKey>,
  ): Promise<SprintListItem[]> {
    const where = await this.projects.visibleProjectsWhere(auth, orgPermissions);
    const rows = await this.prisma.sprint.findMany({
      where: {
        organizationId: auth.organizationId,
        project: where,
        ...(query.status ? { status: query.status } : {}),
      },
      include: this.sprintListInclude(),
      orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
    });
    return rows.map((row) => this.toSprintListItem(row));
  }

  async createSprint(
    auth: AuthContext,
    projectIdOrKey: string,
    input: CreateSprintInput,
    orgPermissions: Set<PermissionKey>,
    meta: RequestMeta,
  ): Promise<SprintDetail> {
    const access = await this.requireManage(auth, projectIdOrKey, orgPermissions);
    const created = await this.prisma.$transaction(async (tx) => {
      const sprint = await tx.sprint.create({
        data: {
          organizationId: auth.organizationId,
          projectId: access.projectId,
          name: input.name,
          goal: input.goal ?? null,
          startDate: parseDate(input.startDate) ?? null,
          endDate: parseDate(input.endDate) ?? null,
          capacityMinutes: input.capacityMinutes ?? null,
          createdById: auth.userId,
        },
      });
      await this.audit.record(
        {
          organizationId: auth.organizationId,
          actorUserId: auth.userId,
          action: 'sprint.created',
          resourceType: 'sprint',
          resourceId: sprint.id,
          meta,
          metadata: { name: sprint.name, projectId: access.projectId },
        },
        tx,
      );
      return sprint;
    });
    return this.getSprint(auth, created.id, orgPermissions);
  }

  async getSprint(
    auth: AuthContext,
    sprintId: string,
    orgPermissions: Set<PermissionKey>,
  ): Promise<SprintDetail> {
    const sprint = await this.requireVisibleSprint(auth, sprintId, orgPermissions);
    return this.loadSprintDetail(auth, sprint.id, orgPermissions);
  }

  async sprintReport(
    auth: AuthContext,
    sprintId: string,
    orgPermissions: Set<PermissionKey>,
  ): Promise<SprintReport> {
    const sprint = await this.requireVisibleSprint(auth, sprintId, orgPermissions);
    const members = await this.prisma.sprintTicket.findMany({
      where: { sprintId: sprint.id, removedAt: null },
      include: {
        ticket: {
          select: {
            id: true,
            storyPoints: true,
            estimateMinutes: true,
            status: { select: { category: true } },
            statusHistory: { orderBy: { createdAt: 'asc' }, include: { toStatus: true } },
          },
        },
      },
    });
    const start = sprint.startDate ?? sprint.startedAt ?? sprint.createdAt;
    const end = sprint.completedAt ?? sprint.endDate ?? new Date();
    const days: string[] = [];
    for (let cursor = new Date(start); cursor <= end; cursor.setUTCDate(cursor.getUTCDate() + 1)) {
      days.push(cursor.toISOString().slice(0, 10));
      if (days.length > 60) break;
    }
    const committedPoints = Number(
      sprint.committedPoints ??
        members.reduce((sum, row) => sum + Number(row.ticket.storyPoints ?? 0), 0),
    );
    const committedMinutes =
      sprint.committedMinutes ??
      members.reduce((sum, row) => sum + (row.ticket.estimateMinutes ?? 0), 0);
    const pointsOn = (day: string) => {
      let completedPoints = 0;
      let completedMinutes = 0;
      for (const row of members) {
        const done = row.ticket.statusHistory.find(
          (item) =>
            item.toStatus.category === 'DONE' && item.createdAt.toISOString().slice(0, 10) <= day,
        );
        if (
          done ||
          (row.ticket.status.category === 'DONE' &&
            day >= (sprint.completedAt ?? new Date()).toISOString().slice(0, 10))
        ) {
          completedPoints += Number(row.ticket.storyPoints ?? 0);
          completedMinutes += row.ticket.estimateMinutes ?? 0;
        }
      }
      return { completedPoints, completedMinutes };
    };
    const burndown = days.map((date) => {
      const done = pointsOn(date);
      return {
        date,
        remainingPoints: String(Math.max(0, committedPoints - done.completedPoints)),
        completedPoints: String(done.completedPoints),
        remainingMinutes: Math.max(0, committedMinutes - done.completedMinutes),
        completedMinutes: done.completedMinutes,
      };
    });
    const completedPoints = members
      .filter((row) => row.ticket.status.category === 'DONE')
      .reduce((sum, row) => sum + Number(row.ticket.storyPoints ?? 0), 0);
    const burnup = days.map((date) => {
      const done = pointsOn(date);
      return {
        date,
        remainingPoints: String(Math.max(0, committedPoints - done.completedPoints)),
        completedPoints: String(done.completedPoints),
        remainingMinutes: Math.max(0, committedMinutes - done.completedMinutes),
        completedMinutes: done.completedMinutes,
      };
    });
    const [scopeAdded, scopeRemoved] = await Promise.all([
      this.prisma.sprintScopeEvent.count({ where: { sprintId: sprint.id, type: 'ADDED' } }),
      this.prisma.sprintScopeEvent.count({ where: { sprintId: sprint.id, type: 'REMOVED' } }),
    ]);
    return {
      sprintId: sprint.id,
      name: sprint.name,
      committedPoints: String(committedPoints),
      completedPoints: String(completedPoints),
      velocityPoints: String(completedPoints),
      commitmentVsCompletion: `${completedPoints} of ${committedPoints} points`,
      burndown,
      burnup,
      carryoverCount: members.filter((row) => row.ticket.status.category !== 'DONE').length,
      scopeAdded,
      scopeRemoved,
    };
  }

  async updateSprint(
    auth: AuthContext,
    sprintId: string,
    input: UpdateSprintInput,
    orgPermissions: Set<PermissionKey>,
    meta: RequestMeta,
  ): Promise<SprintDetail> {
    const sprint = await this.requireManageSprint(auth, sprintId, orgPermissions);
    if (sprint.status === 'COMPLETED')
      throw AppException.conflict('Completed sprints cannot be edited.');
    const startDate = input.startDate === undefined ? dateOnly(sprint.startDate) : input.startDate;
    const endDate = input.endDate === undefined ? dateOnly(sprint.endDate) : input.endDate;
    if (startDate && endDate && startDate > endDate) {
      throw AppException.validation([
        { path: 'endDate', message: 'End date must be on or after the start date' },
      ]);
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.sprint.update({
        where: { id: sprint.id },
        data: {
          name: input.name,
          goal: input.goal,
          startDate: parseDate(input.startDate),
          endDate: parseDate(input.endDate),
          capacityMinutes: input.capacityMinutes,
        },
      });
      await this.audit.record(
        {
          organizationId: auth.organizationId,
          actorUserId: auth.userId,
          action: 'sprint.updated',
          resourceType: 'sprint',
          resourceId: sprint.id,
          meta,
        },
        tx,
      );
    });
    return this.getSprint(auth, sprint.id, orgPermissions);
  }

  async startSprint(
    auth: AuthContext,
    sprintId: string,
    orgPermissions: Set<PermissionKey>,
    meta: RequestMeta,
  ): Promise<SprintDetail> {
    const sprint = await this.requireManageSprint(auth, sprintId, orgPermissions);
    if (sprint.status !== 'PLANNED')
      throw AppException.conflict('Only a planned sprint can be started.');
    if (!sprint.startDate || !sprint.endDate) {
      throw AppException.validation([
        { path: 'startDate', message: 'Set start and end dates before starting the sprint' },
      ]);
    }
    const active = await this.prisma.sprint.findFirst({
      where: { projectId: sprint.projectId, status: 'ACTIVE' },
      select: { id: true, name: true },
    });
    if (active)
      throw AppException.conflict(`Complete ${active.name} before starting another sprint.`);
    const totals = await this.ticketTotals(sprint.id);
    await this.prisma.$transaction(async (tx) => {
      await tx.sprint.update({
        where: { id: sprint.id },
        data: {
          status: 'ACTIVE',
          startedById: auth.userId,
          startedAt: new Date(),
          committedPoints: totals.points,
          committedMinutes: totals.minutes,
        },
      });
      await this.audit.record(
        {
          organizationId: auth.organizationId,
          actorUserId: auth.userId,
          action: 'sprint.started',
          resourceType: 'sprint',
          resourceId: sprint.id,
          meta,
          metadata: { committedPoints: totals.points, committedMinutes: totals.minutes },
        },
        tx,
      );
    });
    return this.getSprint(auth, sprint.id, orgPermissions);
  }

  async completeSprint(
    auth: AuthContext,
    sprintId: string,
    input: CompleteSprintInput,
    orgPermissions: Set<PermissionKey>,
    meta: RequestMeta,
  ): Promise<SprintDetail> {
    const sprint = await this.requireManageSprint(auth, sprintId, orgPermissions);
    if (sprint.status !== 'ACTIVE')
      throw AppException.conflict('Only an active sprint can be completed.');
    let nextSprint: { id: string; name: string; status: string; projectId: string } | null = null;
    if (input.incompleteAction === 'next_sprint') {
      nextSprint = await this.prisma.sprint.findFirst({
        where: { id: input.nextSprintId, organizationId: auth.organizationId },
        select: { id: true, name: true, status: true, projectId: true },
      });
      if (!nextSprint || nextSprint.projectId !== sprint.projectId) {
        throw AppException.notFound('Sprint not found.');
      }
      if (nextSprint.status !== 'PLANNED') {
        throw AppException.conflict('Incomplete tickets can move only into a planned sprint.');
      }
    }

    const members = await this.prisma.sprintTicket.findMany({
      where: { sprintId: sprint.id, removedAt: null },
      include: {
        ticket: {
          select: {
            id: true,
            storyPoints: true,
            estimateMinutes: true,
            status: { select: { category: true } },
          },
        },
      },
    });
    const completed = members.filter((row) => row.ticket.status.category === 'DONE');
    const incomplete = members.filter((row) => row.ticket.status.category !== 'DONE');
    const completedPoints = completed.reduce(
      (sum, row) => sum + Number(row.ticket.storyPoints ?? 0),
      0,
    );
    const completedMinutes = completed.reduce(
      (sum, row) => sum + (row.ticket.estimateMinutes ?? 0),
      0,
    );
    const committedPoints = Number(sprint.committedPoints ?? 0);
    const committedMinutes = sprint.committedMinutes ?? 0;

    await this.prisma.$transaction(async (tx) => {
      const now = new Date();
      for (const row of incomplete) {
        await tx.sprintTicket.update({
          where: { id: row.id },
          data: { removedAt: now },
        });
        if (nextSprint) {
          await this.attachTicket(tx, auth, nextSprint.id, row.ticketId, false);
        }
      }
      await tx.sprintMetricsSnapshot.create({
        data: {
          organizationId: auth.organizationId,
          sprintId: sprint.id,
          committedPoints,
          completedPoints,
          committedMinutes,
          completedMinutes,
          completedTicketCount: completed.length,
          incompleteTicketCount: incomplete.length,
        },
      });
      await tx.sprint.update({
        where: { id: sprint.id },
        data: { status: 'COMPLETED', completedById: auth.userId, completedAt: now },
      });
      await this.audit.record(
        {
          organizationId: auth.organizationId,
          actorUserId: auth.userId,
          action: 'sprint.completed',
          resourceType: 'sprint',
          resourceId: sprint.id,
          meta,
          metadata: {
            incompleteAction: input.incompleteAction,
            nextSprintId: nextSprint?.id ?? null,
            completedTicketCount: completed.length,
            incompleteTicketCount: incomplete.length,
          },
        },
        tx,
      );
    });
    return this.getSprint(auth, sprint.id, orgPermissions);
  }

  async addTickets(
    auth: AuthContext,
    sprintId: string,
    input: AddSprintTicketsInput,
    orgPermissions: Set<PermissionKey>,
    meta: RequestMeta,
  ): Promise<SprintDetail> {
    const sprint = await this.requireManageSprint(auth, sprintId, orgPermissions);
    if (sprint.status === 'COMPLETED')
      throw AppException.conflict('Completed sprints cannot take new tickets.');
    const tickets = await this.prisma.ticket.findMany({
      where: {
        organizationId: auth.organizationId,
        projectId: sprint.projectId,
        deletedAt: null,
        id: { in: input.ticketIds },
      },
      select: { id: true, key: true },
    });
    if (tickets.length !== input.ticketIds.length) {
      throw AppException.validation([
        { path: 'ticketIds', message: 'Every ticket must belong to this project' },
      ]);
    }
    await this.prisma.$transaction(async (tx) => {
      for (const ticket of tickets) {
        await this.attachTicket(tx, auth, sprint.id, ticket.id, sprint.status === 'ACTIVE');
      }
      await this.audit.record(
        {
          organizationId: auth.organizationId,
          actorUserId: auth.userId,
          action: 'sprint.tickets_added',
          resourceType: 'sprint',
          resourceId: sprint.id,
          meta,
          metadata: { ticketIds: input.ticketIds },
        },
        tx,
      );
    });
    return this.getSprint(auth, sprint.id, orgPermissions);
  }

  async removeTicket(
    auth: AuthContext,
    sprintId: string,
    ticketId: string,
    orgPermissions: Set<PermissionKey>,
    meta: RequestMeta,
  ): Promise<SprintDetail> {
    const sprint = await this.requireManageSprint(auth, sprintId, orgPermissions);
    if (sprint.status === 'COMPLETED')
      throw AppException.conflict('Completed sprints keep their membership history.');
    const membership = await this.prisma.sprintTicket.findFirst({
      where: { sprintId: sprint.id, ticketId, removedAt: null },
    });
    if (!membership) throw AppException.notFound('Ticket is not in this sprint.');
    await this.prisma.$transaction(async (tx) => {
      await tx.sprintTicket.update({
        where: { id: membership.id },
        data: { removedAt: new Date() },
      });
      if (sprint.status === 'ACTIVE') {
        await tx.sprintScopeEvent.create({
          data: {
            organizationId: auth.organizationId,
            sprintId: sprint.id,
            ticketId,
            actorUserId: auth.userId,
            type: 'REMOVED',
          },
        });
      }
      await this.audit.record(
        {
          organizationId: auth.organizationId,
          actorUserId: auth.userId,
          action: 'sprint.ticket_removed',
          resourceType: 'sprint',
          resourceId: sprint.id,
          meta,
          metadata: { ticketId },
        },
        tx,
      );
    });
    return this.getSprint(auth, sprint.id, orgPermissions);
  }

  async reorderSprint(
    auth: AuthContext,
    sprintId: string,
    input: ReorderSprintTicketsInput,
    orgPermissions: Set<PermissionKey>,
    meta: RequestMeta,
  ): Promise<SprintDetail> {
    const sprint = await this.requireManageSprint(auth, sprintId, orgPermissions);
    if (sprint.status === 'COMPLETED')
      throw AppException.conflict('Completed sprints cannot be reordered.');
    const members = await this.prisma.sprintTicket.findMany({
      where: { sprintId: sprint.id, removedAt: null, ticketId: { in: input.ticketIds } },
      select: { id: true, ticketId: true },
    });
    if (members.length !== input.ticketIds.length) {
      throw AppException.validation([
        { path: 'ticketIds', message: 'Every ticket must currently be in this sprint' },
      ]);
    }
    const byTicket = new Map(members.map((row) => [row.ticketId, row.id]));
    await this.prisma.$transaction(async (tx) => {
      for (const [index, ticketId] of input.ticketIds.entries()) {
        await tx.sprintTicket.update({
          where: { id: byTicket.get(ticketId)! },
          data: { rank: (index + 1) * RANK_STEP },
        });
      }
      await this.audit.record(
        {
          organizationId: auth.organizationId,
          actorUserId: auth.userId,
          action: 'sprint.reordered',
          resourceType: 'sprint',
          resourceId: sprint.id,
          meta,
        },
        tx,
      );
    });
    return this.getSprint(auth, sprint.id, orgPermissions);
  }

  private async attachTicket(
    tx: Prisma.TransactionClient,
    auth: AuthContext,
    sprintId: string,
    ticketId: string,
    recordScope: boolean,
  ) {
    const open = await tx.sprintTicket.findFirst({
      where: {
        ticketId,
        removedAt: null,
        sprint: { status: { in: ['PLANNED', 'ACTIVE'] } },
      },
      include: { sprint: { select: { id: true, name: true } } },
    });
    if (open?.sprintId === sprintId) return;
    if (open) {
      throw AppException.conflict(`This ticket is already in ${open.sprint.name}.`);
    }
    const existing = await tx.sprintTicket.findUnique({
      where: { sprintId_ticketId: { sprintId, ticketId } },
    });
    const maxRank = await tx.sprintTicket.aggregate({
      where: { sprintId, removedAt: null },
      _max: { rank: true },
    });
    const rank = (maxRank._max.rank ?? 0) + RANK_STEP;
    if (existing) {
      await tx.sprintTicket.update({
        where: { id: existing.id },
        data: { removedAt: null, addedAt: new Date(), addedById: auth.userId, rank },
      });
    } else {
      await tx.sprintTicket.create({
        data: {
          organizationId: auth.organizationId,
          sprintId,
          ticketId,
          addedById: auth.userId,
          rank,
        },
      });
    }
    if (recordScope) {
      await tx.sprintScopeEvent.create({
        data: {
          organizationId: auth.organizationId,
          sprintId,
          ticketId,
          actorUserId: auth.userId,
          type: 'ADDED',
        },
      });
    }
  }

  private backlogWhere(
    organizationId: string,
    projectId: string,
    query: Pick<ListBacklogQuery, 'includeDone' | 'type' | 'priority' | 'assigneeId' | 'epicId'>,
  ): Prisma.TicketWhereInput {
    return {
      organizationId,
      projectId,
      deletedAt: null,
      sprintTickets: {
        none: { removedAt: null, sprint: { status: { in: ['PLANNED', 'ACTIVE'] } } },
      },
      ...(query.includeDone ? {} : { status: { category: { not: 'DONE' } } }),
      ...(query.type ? { type: query.type } : {}),
      ...(query.priority ? { priority: query.priority } : {}),
      ...(query.assigneeId ? { assigneeId: query.assigneeId } : {}),
      ...(query.epicId ? { epicId: query.epicId } : {}),
    };
  }

  private async requireManage(
    auth: AuthContext,
    projectIdOrKey: string,
    orgPermissions: Set<PermissionKey>,
  ) {
    const access = await this.projects.requireVisible(auth, projectIdOrKey, orgPermissions);
    this.projects.requirePermission(access, 'sprints.manage');
    if (access.status === 'ARCHIVED') {
      throw AppException.conflict('Restore the project before changing the backlog or sprints.');
    }
    return access;
  }

  private async requireSprint(auth: AuthContext, sprintId: string) {
    const sprint = await this.prisma.sprint.findFirst({
      where: { id: sprintId, organizationId: auth.organizationId },
    });
    if (!sprint) throw AppException.notFound('Sprint not found.');
    return sprint;
  }

  private async requireVisibleSprint(
    auth: AuthContext,
    sprintId: string,
    orgPermissions: Set<PermissionKey>,
  ) {
    const sprint = await this.requireSprint(auth, sprintId);
    const access = await this.projects.requireVisible(auth, sprint.projectId, orgPermissions);
    this.projects.requirePermission(access, 'tickets.read');
    return sprint;
  }

  private async requireManageSprint(
    auth: AuthContext,
    sprintId: string,
    orgPermissions: Set<PermissionKey>,
  ) {
    const sprint = await this.requireSprint(auth, sprintId);
    await this.requireManage(auth, sprint.projectId, orgPermissions);
    return sprint;
  }

  private sprintListInclude() {
    return {
      project: { select: { id: true, key: true, name: true } },
      tickets: {
        where: { removedAt: null },
        select: { ticket: { select: { storyPoints: true, estimateMinutes: true } } },
      },
    } as const;
  }

  private toSprintListItem(row: {
    id: string;
    name: string;
    goal: string | null;
    status: SprintListItem['status'];
    startDate: Date | null;
    endDate: Date | null;
    committedPoints: Prisma.Decimal | null;
    committedMinutes: number | null;
    createdAt: Date;
    project: { id: string; key: string; name: string };
    tickets: { ticket: { storyPoints: Prisma.Decimal | null; estimateMinutes: number | null } }[];
  }): SprintListItem {
    const livePoints = row.tickets.reduce(
      (sum, item) => sum + Number(item.ticket.storyPoints ?? 0),
      0,
    );
    const liveMinutes = row.tickets.reduce(
      (sum, item) => sum + (item.ticket.estimateMinutes ?? 0),
      0,
    );
    return {
      id: row.id,
      project: row.project,
      name: row.name,
      goal: row.goal,
      status: row.status,
      startDate: dateOnly(row.startDate),
      endDate: dateOnly(row.endDate),
      ticketCount: row.tickets.length,
      committedPoints:
        row.status === 'PLANNED' ? String(livePoints) : points(row.committedPoints ?? livePoints),
      committedMinutes:
        row.status === 'PLANNED' ? liveMinutes : (row.committedMinutes ?? liveMinutes),
      createdAt: row.createdAt.toISOString(),
    };
  }

  private toBoardItem(
    row: Parameters<ScrumService['toBacklogItem']>[0],
    transitions: WorkflowTransitionItem[],
  ): BoardTicketItem {
    const item = this.toBacklogItem(row);
    return {
      id: item.id,
      key: item.key,
      ticketNumber: item.ticketNumber,
      title: item.title,
      type: item.type,
      priority: item.priority,
      status: item.status,
      reporter: item.reporter,
      assignee: item.assignee,
      dueDate: item.dueDate,
      labels: item.labels,
      updatedAt: item.updatedAt,
      availableTransitions: transitions.filter(
        (transition) => transition.fromStatusId === item.status.id,
      ),
    };
  }

  private toBacklogItem(row: {
    id: string;
    key: string;
    ticketNumber: number;
    title: string;
    type: BacklogTicketItem['type'];
    priority: BacklogTicketItem['priority'];
    dueDate: Date | null;
    updatedAt: Date;
    storyPoints: Prisma.Decimal | null;
    estimateMinutes: number | null;
    backlogRank: number;
    status: BacklogTicketItem['status'];
    reporter: Parameters<typeof toUserRef>[0];
    assignee: Parameters<typeof toUserRef>[0] | null;
    epic: { id: string; key: string; title: string } | null;
    labels: { label: { id: string; name: string; color: string } }[];
  }): BacklogTicketItem {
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
      storyPoints: row.storyPoints == null ? null : row.storyPoints.toString(),
      estimateMinutes: row.estimateMinutes,
      backlogRank: row.backlogRank,
      epic: row.epic,
    };
  }

  private async ticketTotals(sprintId: string) {
    const rows = await this.prisma.sprintTicket.findMany({
      where: { sprintId, removedAt: null },
      select: { ticket: { select: { storyPoints: true, estimateMinutes: true } } },
    });
    return {
      points: rows.reduce((sum, row) => sum + Number(row.ticket.storyPoints ?? 0), 0),
      minutes: rows.reduce((sum, row) => sum + (row.ticket.estimateMinutes ?? 0), 0),
    };
  }

  private async loadSprintDetail(
    auth: AuthContext,
    sprintId: string,
    orgPermissions: Set<PermissionKey>,
  ): Promise<SprintDetail> {
    const sprint = await this.prisma.sprint.findFirstOrThrow({
      where: { id: sprintId, organizationId: auth.organizationId },
      include: {
        ...this.sprintListInclude(),
        createdBy: { select: userRefSelect },
        startedBy: { select: userRefSelect },
        completedBy: { select: userRefSelect },
        tickets: {
          where: { removedAt: null },
          orderBy: { rank: 'asc' },
          include: { ticket: { select: backlogSelect } },
        },
        scopeEvents: {
          orderBy: { createdAt: 'desc' },
          include: {
            ticket: { select: { id: true, key: true, title: true } },
            actor: { select: userRefSelect },
          },
        },
        metrics: { orderBy: { capturedAt: 'desc' }, take: 1 },
      },
    });
    const access = await this.projects.requireVisible(auth, sprint.projectId, orgPermissions);
    const capacity = await this.capacityFor(sprint);
    const metricsRow = sprint.metrics[0];
    const metrics: SprintMetrics | null = metricsRow
      ? {
          committedPoints: metricsRow.committedPoints.toString(),
          completedPoints: metricsRow.completedPoints.toString(),
          committedMinutes: metricsRow.committedMinutes,
          completedMinutes: metricsRow.completedMinutes,
          completedTicketCount: metricsRow.completedTicketCount,
          incompleteTicketCount: metricsRow.incompleteTicketCount,
          capturedAt: metricsRow.capturedAt.toISOString(),
        }
      : null;
    const list = this.toSprintListItem(sprint);
    return {
      ...list,
      createdBy: toUserRef(sprint.createdBy),
      startedBy: sprint.startedBy ? toUserRef(sprint.startedBy) : null,
      completedBy: sprint.completedBy ? toUserRef(sprint.completedBy) : null,
      startedAt: sprint.startedAt?.toISOString() ?? null,
      completedAt: sprint.completedAt?.toISOString() ?? null,
      tickets: sprint.tickets.map((row) => this.toBacklogItem(row.ticket)),
      capacity,
      scopeEvents: sprint.scopeEvents.map((event): SprintScopeEventItem => ({
        id: event.id,
        type: event.type,
        ticket: event.ticket,
        actor: event.actor ? toUserRef(event.actor) : null,
        createdAt: event.createdAt.toISOString(),
      })),
      metrics,
      summary: metrics
        ? `${sprint.name} finished with ${metrics.completedTicketCount} completed and ${metrics.incompleteTicketCount} incomplete tickets.`
        : null,
      permissions: [...access.permissions],
    };
  }

  private async capacityFor(sprint: {
    id: string;
    organizationId: string;
    projectId: string;
    startDate: Date | null;
    endDate: Date | null;
    capacityMinutes: number | null;
  }): Promise<SprintCapacity> {
    const org = await this.prisma.organization.findUniqueOrThrow({
      where: { id: sprint.organizationId },
      select: { workingDays: true, workDayStart: true, workDayEnd: true },
    });
    const members = await this.prisma.projectMember.findMany({
      where: { projectId: sprint.projectId },
      include: {
        user: {
          select: {
            ...userRefSelect,
            workingDays: true,
            workDayStart: true,
            workDayEnd: true,
          },
        },
      },
    });
    const start = dateOnly(sprint.startDate);
    const end = dateOnly(sprint.endDate);
    const totals = await this.ticketTotals(sprint.id);
    const memberRows = members.map((member) => {
      const workingDays = member.user.workingDays.length
        ? member.user.workingDays
        : org.workingDays;
      const minutesPerDay = minutesBetween(
        member.user.workDayStart ?? org.workDayStart,
        member.user.workDayEnd ?? org.workDayEnd,
      );
      const workingDayCount = start && end ? countWorkingDays(start, end, workingDays) : 0;
      return {
        user: toUserRef(member.user),
        workingDays,
        minutesPerDay,
        availableMinutes: workingDayCount * minutesPerDay,
      };
    });
    const nominalMinutes = memberRows.reduce((sum, row) => sum + row.availableMinutes, 0);
    const capacityMinutes = sprint.capacityMinutes ?? nominalMinutes;
    const workingDayCount = start && end ? countWorkingDays(start, end, org.workingDays) : 0;
    return {
      workingDayCount,
      nominalMinutes,
      capacityMinutes,
      overridden: sprint.capacityMinutes != null,
      committedMinutes: totals.minutes,
      committedPoints: String(totals.points),
      overCapacity: totals.minutes > capacityMinutes && capacityMinutes > 0,
      assumptions: [
        'Capacity uses each project member’s working days and hours, falling back to the organization defaults.',
        'Leave and holidays are not deducted yet.',
        'Story points stay separate from hour estimates and are never converted into hours.',
      ],
      members: memberRows,
    };
  }
}
