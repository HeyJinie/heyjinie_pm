import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type {
  BulkEditOutcome,
  BulkEditResult,
  PermissionKey,
  SavedTicketFilterItem,
  TicketTemplateItem,
} from '@hey/shared-types';
import {
  savedFilterQuerySchema,
  type BulkEditTicketsInput,
  type SaveFilterInput,
  type SaveTicketTemplateInput,
  type UpdateSavedFilterInput,
  type UpdateTicketTemplateInput,
} from '@hey/shared-validation';
import { AuditService } from '../audit/audit.service';
import type { AuthContext } from '../auth/auth-context';
import { AppException } from '../common/http/app-exception';
import type { RequestMeta } from '../common/http/request-context';
import { PrismaService } from '../prisma/prisma.service';
import { ProjectAccessService } from '../projects/project-access.service';
import { toUserRef, userRefSelect } from '../users/users.mapper';
import { TicketsService } from './tickets.service';

/**
 * Team productivity tools on top of tickets: saved filters and bulk edit
 * (P1-39) and ticket templates (P1-41).
 */
@Injectable()
export class TicketToolsService {
  private readonly logger = new Logger(TicketToolsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly projects: ProjectAccessService,
    private readonly tickets: TicketsService,
    private readonly audit: AuditService,
  ) {}

  // ----- Saved filters -----

  /** Your own filters plus filters teammates shared with the project. */
  async listFilters(
    auth: AuthContext,
    projectIdOrKey: string,
    orgPermissions: Set<PermissionKey>,
  ): Promise<SavedTicketFilterItem[]> {
    const access = await this.projects.requireVisible(auth, projectIdOrKey, orgPermissions);
    this.projects.requirePermission(access, 'tickets.read');
    const rows = await this.prisma.savedTicketFilter.findMany({
      where: {
        projectId: access.projectId,
        OR: [{ ownerId: auth.userId }, { isShared: true }],
      },
      orderBy: [{ name: 'asc' }],
      include: { owner: { select: userRefSelect } },
    });
    return rows.map((row) => this.toFilterItem(row, auth.userId));
  }

  async createFilter(
    auth: AuthContext,
    projectIdOrKey: string,
    input: SaveFilterInput,
    orgPermissions: Set<PermissionKey>,
  ): Promise<SavedTicketFilterItem> {
    const access = await this.projects.requireVisible(auth, projectIdOrKey, orgPermissions);
    this.projects.requirePermission(access, 'tickets.read');
    try {
      const row = await this.prisma.savedTicketFilter.create({
        data: {
          organizationId: auth.organizationId,
          projectId: access.projectId,
          ownerId: auth.userId,
          name: input.name,
          query: input.query,
          isShared: input.isShared,
        },
        include: { owner: { select: userRefSelect } },
      });
      return this.toFilterItem(row, auth.userId);
    } catch (error) {
      throw this.duplicateName(error, 'You already have a filter with this name.');
    }
  }

  /** Only the owner may change or delete a filter, shared or not. */
  async updateFilter(
    auth: AuthContext,
    filterId: string,
    input: UpdateSavedFilterInput,
  ): Promise<SavedTicketFilterItem> {
    await this.ownFilter(auth, filterId);
    try {
      const row = await this.prisma.savedTicketFilter.update({
        where: { id: filterId },
        data: input,
        include: { owner: { select: userRefSelect } },
      });
      return this.toFilterItem(row, auth.userId);
    } catch (error) {
      throw this.duplicateName(error, 'You already have a filter with this name.');
    }
  }

  async deleteFilter(auth: AuthContext, filterId: string): Promise<void> {
    await this.ownFilter(auth, filterId);
    await this.prisma.savedTicketFilter.delete({ where: { id: filterId } });
  }

  // ----- Bulk edit -----

  /**
   * Applies the same change to many tickets of one project. Each ticket goes
   * through the normal single-ticket operations, so permissions, workflow
   * transition rules, history, notifications and automation all still apply.
   * Tickets that fail are reported individually; the rest are still updated.
   */
  async bulkEdit(
    auth: AuthContext,
    projectIdOrKey: string,
    input: BulkEditTicketsInput,
    orgPermissions: Set<PermissionKey>,
    meta: RequestMeta,
  ): Promise<BulkEditResult> {
    const access = await this.projects.requireVisible(auth, projectIdOrKey, orgPermissions);
    this.projects.requirePermission(access, 'tickets.update');

    // Only tickets of this project count; anything else is "not found", never
    // revealing tickets in projects the caller cannot see.
    const found = await this.prisma.ticket.findMany({
      where: {
        id: { in: input.ticketIds },
        organizationId: auth.organizationId,
        projectId: access.projectId,
        deletedAt: null,
      },
      select: { id: true, key: true },
    });
    const keyById = new Map(found.map((t) => [t.id, t.key]));
    const { assigneeId, priority, dueDate, statusId, addLabelId } = input.changes;

    const results: BulkEditOutcome[] = [];
    for (const ticketId of input.ticketIds) {
      const key = keyById.get(ticketId) ?? null;
      if (!key) {
        results.push({
          ticketId,
          key: null,
          ok: false,
          code: 'NOT_FOUND',
          message: 'Ticket not found in this project.',
        });
        continue;
      }
      try {
        if (priority !== undefined || dueDate !== undefined) {
          await this.tickets.update(auth, ticketId, { priority, dueDate }, orgPermissions, meta);
        }
        if (assigneeId !== undefined) {
          await this.tickets.assign(auth, ticketId, { assigneeId }, orgPermissions, meta);
        }
        if (addLabelId !== undefined) {
          await this.tickets.addLabel(auth, ticketId, { labelId: addLabelId }, orgPermissions);
        }
        if (statusId !== undefined) {
          await this.tickets.transition(
            auth,
            ticketId,
            { toStatusId: statusId },
            orgPermissions,
            meta,
          );
        }
        results.push({ ticketId, key, ok: true });
      } catch (error) {
        if (error instanceof AppException) {
          results.push({ ticketId, key, ok: false, code: error.code, message: error.message });
        } else {
          this.logger.error({ err: error, ticketId }, 'Bulk edit failed for ticket');
          results.push({
            ticketId,
            key,
            ok: false,
            code: 'INTERNAL_ERROR',
            message: 'Could not update this ticket.',
          });
        }
      }
    }

    const updated = results.filter((r) => r.ok).length;
    await this.audit.recordSafely({
      organizationId: auth.organizationId,
      actorUserId: auth.userId,
      action: 'ticket.bulk_edited',
      resourceType: 'project',
      resourceId: access.projectId,
      meta,
      metadata: {
        changes: Object.keys(input.changes),
        requested: input.ticketIds.length,
        updated,
      },
    });
    return { updated, failed: results.length - updated, results };
  }

  // ----- Ticket templates -----

  /** Active templates for the create form; managers also see inactive ones. */
  async listTemplates(
    auth: AuthContext,
    projectIdOrKey: string,
    orgPermissions: Set<PermissionKey>,
  ): Promise<TicketTemplateItem[]> {
    const access = await this.projects.requireVisible(auth, projectIdOrKey, orgPermissions);
    this.projects.requirePermission(access, 'tickets.read');
    const canManage = access.permissions.has('tickets.manage_fields');
    const rows = await this.prisma.ticketTemplate.findMany({
      where: { projectId: access.projectId, ...(canManage ? {} : { isActive: true }) },
      orderBy: [{ isActive: 'desc' }, { name: 'asc' }],
    });
    return rows.map((row) => this.toTemplateItem(row));
  }

  async createTemplate(
    auth: AuthContext,
    projectIdOrKey: string,
    input: SaveTicketTemplateInput,
    orgPermissions: Set<PermissionKey>,
    meta: RequestMeta,
  ): Promise<TicketTemplateItem> {
    const access = await this.projects.requireVisible(auth, projectIdOrKey, orgPermissions);
    this.projects.requirePermission(access, 'tickets.manage_fields');
    await this.assertProjectLabels(access.projectId, input.labelIds);
    try {
      const row = await this.prisma.ticketTemplate.create({
        data: {
          ...input,
          organizationId: auth.organizationId,
          projectId: access.projectId,
          createdById: auth.userId,
        },
      });
      await this.auditTemplate(auth, 'ticket_template.created', row.id, meta, { name: row.name });
      return this.toTemplateItem(row);
    } catch (error) {
      throw this.duplicateName(error, 'A template with this name already exists in the project.');
    }
  }

  async updateTemplate(
    auth: AuthContext,
    templateId: string,
    input: UpdateTicketTemplateInput,
    orgPermissions: Set<PermissionKey>,
    meta: RequestMeta,
  ): Promise<TicketTemplateItem> {
    const template = await this.manageableTemplate(auth, templateId, orgPermissions);
    if (input.labelIds) await this.assertProjectLabels(template.projectId, input.labelIds);
    try {
      const row = await this.prisma.ticketTemplate.update({
        where: { id: templateId },
        data: input,
      });
      await this.auditTemplate(auth, 'ticket_template.updated', row.id, meta, {
        fields: Object.keys(input),
      });
      return this.toTemplateItem(row);
    } catch (error) {
      throw this.duplicateName(error, 'A template with this name already exists in the project.');
    }
  }

  async deleteTemplate(
    auth: AuthContext,
    templateId: string,
    orgPermissions: Set<PermissionKey>,
    meta: RequestMeta,
  ): Promise<void> {
    const template = await this.manageableTemplate(auth, templateId, orgPermissions);
    await this.prisma.ticketTemplate.delete({ where: { id: templateId } });
    await this.auditTemplate(auth, 'ticket_template.deleted', templateId, meta, {
      name: template.name,
    });
  }

  // ----- Helpers -----

  private async ownFilter(auth: AuthContext, filterId: string) {
    const filter = await this.prisma.savedTicketFilter.findFirst({
      where: { id: filterId, organizationId: auth.organizationId },
      select: { ownerId: true, isShared: true },
    });
    // Someone else's private filter is invisible: 404, not 403.
    if (!filter || (filter.ownerId !== auth.userId && !filter.isShared)) {
      throw AppException.notFound('Saved filter not found.');
    }
    if (filter.ownerId !== auth.userId) {
      throw AppException.forbidden('Only the person who saved this filter can change it.');
    }
  }

  private async manageableTemplate(
    auth: AuthContext,
    templateId: string,
    orgPermissions: Set<PermissionKey>,
  ) {
    const template = await this.prisma.ticketTemplate.findFirst({
      where: { id: templateId, organizationId: auth.organizationId },
      select: { id: true, projectId: true, name: true },
    });
    if (!template) throw AppException.notFound('Template not found.');
    // Same 404 for a template in a project the caller cannot see.
    const access = await this.projects.requireVisible(auth, template.projectId, orgPermissions);
    this.projects.requirePermission(access, 'tickets.manage_fields');
    return template;
  }

  private async assertProjectLabels(projectId: string, labelIds: string[]): Promise<void> {
    if (labelIds.length === 0) return;
    const count = await this.prisma.label.count({ where: { id: { in: labelIds }, projectId } });
    if (count !== new Set(labelIds).size) {
      throw AppException.validation([
        { path: 'labelIds', message: 'Choose labels from this project' },
      ]);
    }
  }

  private auditTemplate(
    auth: AuthContext,
    action: string,
    templateId: string,
    meta: RequestMeta,
    metadata: Prisma.InputJsonObject,
  ) {
    return this.audit.recordSafely({
      organizationId: auth.organizationId,
      actorUserId: auth.userId,
      action,
      resourceType: 'ticket_template',
      resourceId: templateId,
      meta,
      metadata,
    });
  }

  private duplicateName(error: unknown, message: string): unknown {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      return AppException.conflict(message, [{ path: 'name', message: 'Already in use' }]);
    }
    return error;
  }

  private toFilterItem(
    row: {
      id: string;
      name: string;
      isShared: boolean;
      ownerId: string;
      query: Prisma.JsonValue;
      updatedAt: Date;
      owner: { id: string; name: string; email: string; avatarUrl: string | null };
    },
    userId: string,
  ): SavedTicketFilterItem {
    // Re-validate stored JSON so a malformed row can never reach the client as-is.
    const parsed = savedFilterQuerySchema.safeParse(row.query);
    return {
      id: row.id,
      name: row.name,
      isShared: row.isShared,
      mine: row.ownerId === userId,
      owner: toUserRef(row.owner),
      query: parsed.success ? parsed.data : {},
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  private toTemplateItem(row: {
    id: string;
    name: string;
    description: string | null;
    type: TicketTemplateItem['type'];
    priority: TicketTemplateItem['priority'];
    titlePrefix: string | null;
    body: string | null;
    acceptanceCriteria: string | null;
    estimateMinutes: number | null;
    storyPoints: Prisma.Decimal | null;
    labelIds: string[];
    isActive: boolean;
    updatedAt: Date;
  }): TicketTemplateItem {
    return {
      id: row.id,
      name: row.name,
      description: row.description,
      type: row.type,
      priority: row.priority,
      titlePrefix: row.titlePrefix,
      body: row.body,
      acceptanceCriteria: row.acceptanceCriteria,
      estimateMinutes: row.estimateMinutes,
      storyPoints: row.storyPoints === null ? null : Number(row.storyPoints),
      labelIds: row.labelIds,
      isActive: row.isActive,
      updatedAt: row.updatedAt.toISOString(),
    };
  }
}
