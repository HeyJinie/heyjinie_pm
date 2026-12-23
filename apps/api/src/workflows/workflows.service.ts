import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import {
  DEFAULT_WORKFLOW_KEY,
  DEFAULT_WORKFLOW_STATUSES,
  DEFAULT_WORKFLOW_TRANSITIONS,
  type PermissionKey,
  type WorkflowDetail,
} from '@hey/shared-types';
import type {
  CreateWorkflowStatusInput,
  CreateWorkflowTransitionInput,
  DeleteWorkflowStatusInput,
  UpdateWorkflowStatusInput,
} from '@hey/shared-validation';
import { AuditService } from '../audit/audit.service';
import type { AuthContext } from '../auth/auth-context';
import { AppException } from '../common/http/app-exception';
import type { RequestMeta } from '../common/http/request-context';
import { PrismaService } from '../prisma/prisma.service';
import { ProjectAccessService } from '../projects/project-access.service';

const workflowInclude = {
  statuses: { orderBy: { position: 'asc' as const } },
  transitions: true,
} as const;

@Injectable()
export class WorkflowsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: ProjectAccessService,
    private readonly audit: AuditService,
  ) {}

  async getForProject(
    auth: AuthContext,
    idOrKey: string,
    orgPermissions: Set<PermissionKey>,
  ): Promise<WorkflowDetail> {
    const access = await this.access.requireVisible(auth, idOrKey, orgPermissions);
    this.access.requirePermission(access, 'projects.read');
    const workflow = await this.ensureProjectWorkflow(auth.organizationId, access.projectId);
    return this.toDetail(workflow);
  }

  async addStatus(
    auth: AuthContext,
    idOrKey: string,
    input: CreateWorkflowStatusInput,
    orgPermissions: Set<PermissionKey>,
    meta: RequestMeta,
  ): Promise<WorkflowDetail> {
    const workflow = await this.requireEditable(auth, idOrKey, orgPermissions);
    const position = workflow.statuses.length;
    await this.prisma.$transaction(async (tx) => {
      await tx.workflowStatus.create({
        data: {
          organizationId: auth.organizationId,
          workflowId: workflow.id,
          key: input.key,
          name: input.name,
          category: input.category,
          position,
        },
      });
      await this.audit.record(
        {
          organizationId: auth.organizationId,
          actorUserId: auth.userId,
          action: 'workflow.status.created',
          resourceType: 'workflow',
          resourceId: workflow.id,
          meta,
          metadata: { key: input.key },
        },
        tx,
      );
    });
    return this.getForProject(auth, idOrKey, orgPermissions);
  }

  async updateStatus(
    auth: AuthContext,
    idOrKey: string,
    statusId: string,
    input: UpdateWorkflowStatusInput,
    orgPermissions: Set<PermissionKey>,
    meta: RequestMeta,
  ): Promise<WorkflowDetail> {
    const workflow = await this.requireEditable(auth, idOrKey, orgPermissions);
    const status = workflow.statuses.find((item) => item.id === statusId);
    if (!status) throw AppException.notFound('Status not found.');
    await this.prisma.$transaction(async (tx) => {
      await tx.workflowStatus.update({ where: { id: statusId }, data: input });
      await this.audit.record(
        {
          organizationId: auth.organizationId,
          actorUserId: auth.userId,
          action: 'workflow.status.updated',
          resourceType: 'workflow',
          resourceId: workflow.id,
          meta,
        },
        tx,
      );
    });
    return this.getForProject(auth, idOrKey, orgPermissions);
  }

  async deleteStatus(
    auth: AuthContext,
    idOrKey: string,
    statusId: string,
    input: DeleteWorkflowStatusInput,
    orgPermissions: Set<PermissionKey>,
    meta: RequestMeta,
  ): Promise<WorkflowDetail> {
    const workflow = await this.requireEditable(auth, idOrKey, orgPermissions);
    const status = workflow.statuses.find((item) => item.id === statusId);
    const target = workflow.statuses.find((item) => item.id === input.moveToStatusId);
    if (!status || !target) throw AppException.notFound('Status not found.');
    if (status.id === target.id) {
      throw AppException.validation([
        { path: 'moveToStatusId', message: 'Choose a different status' },
      ]);
    }
    if (status.isInitial) {
      throw AppException.conflict('The initial status cannot be deleted.');
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.ticket.updateMany({
        where: { statusId: status.id, deletedAt: null },
        data: { statusId: target.id },
      });
      await tx.workflowTransition.deleteMany({
        where: { OR: [{ fromStatusId: status.id }, { toStatusId: status.id }] },
      });
      await tx.workflowStatus.delete({ where: { id: status.id } });
      await this.audit.record(
        {
          organizationId: auth.organizationId,
          actorUserId: auth.userId,
          action: 'workflow.status.deleted',
          resourceType: 'workflow',
          resourceId: workflow.id,
          meta,
          metadata: { from: status.key, to: target.key },
        },
        tx,
      );
    });
    return this.getForProject(auth, idOrKey, orgPermissions);
  }

  async addTransition(
    auth: AuthContext,
    idOrKey: string,
    input: CreateWorkflowTransitionInput,
    orgPermissions: Set<PermissionKey>,
    meta: RequestMeta,
  ): Promise<WorkflowDetail> {
    const workflow = await this.requireEditable(auth, idOrKey, orgPermissions);
    const ids = new Set(workflow.statuses.map((status) => status.id));
    if (!ids.has(input.fromStatusId) || !ids.has(input.toStatusId)) {
      throw AppException.validation([
        { path: 'toStatusId', message: 'Choose statuses from this workflow' },
      ]);
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.workflowTransition.create({
        data: {
          organizationId: auth.organizationId,
          workflowId: workflow.id,
          fromStatusId: input.fromStatusId,
          toStatusId: input.toStatusId,
          name: input.name,
          allowedRoleKeys: input.allowedRoleKeys,
          requiredFields: input.requiredFields,
          requireAcceptanceCriteria: input.requireAcceptanceCriteria,
          requireCodeReviewUrl: input.requireCodeReviewUrl,
        },
      });
      await this.audit.record(
        {
          organizationId: auth.organizationId,
          actorUserId: auth.userId,
          action: 'workflow.transition.created',
          resourceType: 'workflow',
          resourceId: workflow.id,
          meta,
        },
        tx,
      );
    });
    return this.getForProject(auth, idOrKey, orgPermissions);
  }

  async deleteTransition(
    auth: AuthContext,
    idOrKey: string,
    transitionId: string,
    orgPermissions: Set<PermissionKey>,
    meta: RequestMeta,
  ): Promise<WorkflowDetail> {
    const workflow = await this.requireEditable(auth, idOrKey, orgPermissions);
    const transition = workflow.transitions.find((item) => item.id === transitionId);
    if (!transition) throw AppException.notFound('Transition not found.');
    await this.prisma.$transaction(async (tx) => {
      await tx.workflowTransition.delete({ where: { id: transitionId } });
      await this.audit.record(
        {
          organizationId: auth.organizationId,
          actorUserId: auth.userId,
          action: 'workflow.transition.deleted',
          resourceType: 'workflow',
          resourceId: workflow.id,
          meta,
        },
        tx,
      );
    });
    return this.getForProject(auth, idOrKey, orgPermissions);
  }

  async ensureProjectWorkflow(
    organizationId: string,
    projectId: string,
    tx: Prisma.TransactionClient = this.prisma,
  ) {
    const existing = await tx.workflowDefinition.findUnique({
      where: { projectId },
      include: workflowInclude,
    });
    if (existing) return existing;

    const template = await this.ensureOrgDefault(organizationId, tx);
    const created = await tx.workflowDefinition.create({
      data: {
        organizationId,
        projectId,
        key: template.key,
        name: template.name,
        isDefault: false,
      },
    });
    const statusIds = new Map<string, string>();
    for (const status of template.statuses) {
      const copy = await tx.workflowStatus.create({
        data: {
          organizationId,
          workflowId: created.id,
          key: status.key,
          name: status.name,
          category: status.category,
          position: status.position,
          isInitial: status.isInitial,
        },
      });
      statusIds.set(status.id, copy.id);
    }
    for (const transition of template.transitions) {
      await tx.workflowTransition.create({
        data: {
          organizationId,
          workflowId: created.id,
          fromStatusId: statusIds.get(transition.fromStatusId)!,
          toStatusId: statusIds.get(transition.toStatusId)!,
          name: transition.name,
          allowedRoleKeys: transition.allowedRoleKeys,
          requiredFields: transition.requiredFields,
          requireAcceptanceCriteria: transition.requireAcceptanceCriteria,
          requireCodeReviewUrl: transition.requireCodeReviewUrl,
        },
      });
    }
    await tx.projectTicketCounter.upsert({
      where: { projectId },
      update: {},
      create: { projectId, organizationId, nextNumber: 101 },
    });
    return tx.workflowDefinition.findUniqueOrThrow({
      where: { id: created.id },
      include: workflowInclude,
    });
  }

  async ensureOrgDefault(organizationId: string, tx: Prisma.TransactionClient = this.prisma) {
    const existing = await tx.workflowDefinition.findFirst({
      where: { organizationId, projectId: null, key: DEFAULT_WORKFLOW_KEY },
      include: workflowInclude,
    });
    if (existing) return existing;

    const created = await tx.workflowDefinition.create({
      data: {
        organizationId,
        key: DEFAULT_WORKFLOW_KEY,
        name: 'Default Scrum workflow',
        isDefault: true,
      },
    });
    const statusIds = new Map<string, string>();
    for (const [position, status] of DEFAULT_WORKFLOW_STATUSES.entries()) {
      const row = await tx.workflowStatus.create({
        data: {
          organizationId,
          workflowId: created.id,
          key: status.key,
          name: status.name,
          category: status.category,
          position,
          isInitial: status.isInitial === true,
        },
      });
      statusIds.set(status.key, row.id);
    }
    for (const transition of DEFAULT_WORKFLOW_TRANSITIONS) {
      await tx.workflowTransition.create({
        data: {
          organizationId,
          workflowId: created.id,
          fromStatusId: statusIds.get(transition.from)!,
          toStatusId: statusIds.get(transition.to)!,
          name: transition.name,
          allowedRoleKeys: [...(transition.allowedRoleKeys ?? [])],
          requiredFields: [...(transition.requiredFields ?? [])],
          requireAcceptanceCriteria: transition.requireAcceptanceCriteria === true,
          requireCodeReviewUrl: transition.requireCodeReviewUrl === true,
        },
      });
    }
    return tx.workflowDefinition.findUniqueOrThrow({
      where: { id: created.id },
      include: workflowInclude,
    });
  }

  toDetail(workflow: {
    id: string;
    key: string;
    name: string;
    statuses: {
      id: string;
      key: string;
      name: string;
      category: WorkflowDetail['statuses'][number]['category'];
      position: number;
      isInitial: boolean;
      wipLimit: number | null;
    }[];
    transitions: {
      id: string;
      name: string;
      fromStatusId: string;
      toStatusId: string;
      allowedRoleKeys: string[];
      requiredFields: string[];
      requireAcceptanceCriteria: boolean;
      requireCodeReviewUrl: boolean;
    }[];
  }): WorkflowDetail {
    return {
      id: workflow.id,
      key: workflow.key,
      name: workflow.name,
      statuses: workflow.statuses.map((status) => ({
        id: status.id,
        key: status.key,
        name: status.name,
        category: status.category,
        position: status.position,
        isInitial: status.isInitial,
        wipLimit: status.wipLimit,
      })),
      transitions: workflow.transitions.map((transition) => ({
        id: transition.id,
        name: transition.name,
        fromStatusId: transition.fromStatusId,
        toStatusId: transition.toStatusId,
        allowedRoleKeys: transition.allowedRoleKeys,
        requiredFields: transition.requiredFields,
        requireAcceptanceCriteria: transition.requireAcceptanceCriteria,
        requireCodeReviewUrl: transition.requireCodeReviewUrl,
      })),
    };
  }

  private async requireEditable(
    auth: AuthContext,
    idOrKey: string,
    orgPermissions: Set<PermissionKey>,
  ) {
    const access = await this.access.requireVisible(auth, idOrKey, orgPermissions);
    this.access.requirePermission(access, 'tickets.manage_fields');
    if (access.status === 'ARCHIVED')
      throw AppException.conflict('Restore the project before editing it.');
    return this.ensureProjectWorkflow(auth.organizationId, access.projectId);
  }
}
