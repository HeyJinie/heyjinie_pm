import { Inject, Injectable, forwardRef } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type {
  PermissionKey,
  ProjectActivityItem,
  ProjectDetail,
  ProjectListItem,
} from '@hey/shared-types';
import {
  toSkipTake,
  type AddProjectMemberInput,
  type AddProjectTeamInput,
  type CreateComponentInput,
  type CreateMilestoneInput,
  type CreateProjectInput,
  type ListProjectsQuery,
  type UpdateComponentInput,
  type UpdateMilestoneInput,
  type UpdateProjectInput,
  type UpdateProjectMemberInput,
} from '@hey/shared-validation';
import { AuditService } from '../audit/audit.service';
import type { AuthContext } from '../auth/auth-context';
import { AppException } from '../common/http/app-exception';
import { Paginated } from '../common/http/paginated';
import type { RequestMeta } from '../common/http/request-context';
import { OrgRefsService } from '../common/tenancy/org-refs.service';
import { PermissionsService } from '../permissions/permissions.service';
import { PrismaService } from '../prisma/prisma.service';
import { toUserRef, userRefSelect } from '../users/users.mapper';
import { WorkflowsService } from '../workflows/workflows.service';
import { ProjectAccessService } from './project-access.service';

const dateOnly = (value: Date | null) => (value ? value.toISOString().slice(0, 10) : null);
const parseDate = (value: string | null | undefined) =>
  value === undefined ? undefined : value === null ? null : new Date(`${value}T00:00:00.000Z`);

const listSelect = {
  id: true,
  key: true,
  name: true,
  description: true,
  status: true,
  priority: true,
  visibility: true,
  startDate: true,
  targetEndDate: true,
  updatedAt: true,
  owner: { select: userRefSelect },
  manager: { select: userRefSelect },
  _count: { select: { members: true } },
} as const;

type ListRow = Prisma.ProjectGetPayload<{ select: typeof listSelect }>;

const toListItem = (row: ListRow): ProjectListItem => ({
  id: row.id,
  key: row.key,
  name: row.name,
  description: row.description,
  status: row.status,
  priority: row.priority,
  visibility: row.visibility,
  owner: toUserRef(row.owner),
  manager: toUserRef(row.manager),
  startDate: dateOnly(row.startDate),
  targetEndDate: dateOnly(row.targetEndDate),
  memberCount: row._count.members,
  updatedAt: row.updatedAt.toISOString(),
});

@Injectable()
export class ProjectsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly refs: OrgRefsService,
    private readonly audit: AuditService,
    private readonly access: ProjectAccessService,
    private readonly permissions: PermissionsService,
    @Inject(forwardRef(() => WorkflowsService))
    private readonly workflows: WorkflowsService,
  ) {}

  async list(
    auth: AuthContext,
    query: ListProjectsQuery,
    orgPermissions: Set<PermissionKey>,
  ): Promise<Paginated<ProjectListItem>> {
    const orgWide = await this.access.isOrgWide(auth);
    const visibility: Prisma.ProjectWhereInput[] = orgWide
      ? []
      : [
          {
            OR: [
              { members: { some: { userId: auth.userId } } },
              ...(orgPermissions.has('projects.read')
                ? [{ visibility: 'ORGANIZATION' as const }]
                : []),
            ],
          },
        ];
    const where: Prisma.ProjectWhereInput = {
      organizationId: auth.organizationId,
      ...(query.managerId ? { managerId: query.managerId } : {}),
      ...(query.status
        ? { status: query.status }
        : query.includeArchived
          ? {}
          : { status: { not: 'ARCHIVED' } }),
      AND: [
        ...visibility,
        ...(query.q
          ? [
              {
                OR: [
                  { name: { contains: query.q, mode: 'insensitive' as const } },
                  { key: { contains: query.q.toUpperCase() } },
                ],
              },
            ]
          : []),
      ],
    };
    const orderBy: Prisma.ProjectOrderByWithRelationInput[] = [
      { [query.sort.field]: query.sort.direction },
      { id: 'asc' },
    ];
    const [rows, totalItems] = await this.prisma.$transaction([
      this.prisma.project.findMany({ where, orderBy, select: listSelect, ...toSkipTake(query) }),
      this.prisma.project.count({ where }),
    ]);
    return new Paginated(rows.map(toListItem), { ...query, totalItems });
  }

  async get(
    auth: AuthContext,
    idOrKey: string,
    orgPermissions: Set<PermissionKey>,
  ): Promise<ProjectDetail> {
    const access = await this.access.requireVisible(auth, idOrKey, orgPermissions);
    return this.loadDetail(access.projectId, access.permissions);
  }

  async create(
    auth: AuthContext,
    input: CreateProjectInput,
    orgPermissions: Set<PermissionKey>,
    meta: RequestMeta,
  ): Promise<ProjectDetail> {
    await this.refs.user(auth.organizationId, input.ownerId, 'ownerId');
    await this.refs.user(auth.organizationId, input.managerId, 'managerId');
    await this.assertKeyFree(auth.organizationId, input.key);

    const managerRole = await this.roleByKey(auth.organizationId, 'project_manager');
    const ownerRole = await this.defaultRoleForUser(auth.organizationId, input.ownerId);
    const creatorRole = await this.defaultRoleForUser(auth.organizationId, auth.userId);

    const created = await this.prisma.$transaction(async (tx) => {
      const project = await tx.project.create({
        data: {
          organizationId: auth.organizationId,
          name: input.name,
          key: input.key,
          description: input.description ?? null,
          ownerId: input.ownerId,
          managerId: input.managerId,
          startDate: parseDate(input.startDate) ?? null,
          targetEndDate: parseDate(input.targetEndDate) ?? null,
          priority: input.priority,
          status: input.status,
          visibility: input.visibility,
          defaultWorkflowKey: input.defaultWorkflowKey,
          defaultIssueTypes: input.defaultIssueTypes,
        },
        select: { id: true, key: true },
      });

      const members = new Map<string, string>();
      members.set(input.managerId, managerRole.id);
      members.set(input.ownerId, members.get(input.ownerId) ?? ownerRole.id);
      members.set(auth.userId, members.get(auth.userId) ?? creatorRole.id);
      for (const [userId, roleId] of members) {
        await tx.projectMember.create({
          data: {
            organizationId: auth.organizationId,
            projectId: project.id,
            userId,
            roleId,
          },
        });
      }

      await this.workflows.ensureProjectWorkflow(auth.organizationId, project.id, tx);
      await this.record(
        tx,
        auth,
        meta,
        project.id,
        'project.created',
        `Created project ${project.key}`,
        {
          key: project.key,
          name: input.name,
        },
      );
      return project;
    });

    return this.get(auth, created.id, orgPermissions);
  }

  async update(
    auth: AuthContext,
    idOrKey: string,
    input: UpdateProjectInput,
    orgPermissions: Set<PermissionKey>,
    meta: RequestMeta,
  ): Promise<ProjectDetail> {
    const access = await this.access.requireVisible(auth, idOrKey, orgPermissions);
    this.access.requirePermission(access, 'projects.update');
    this.assertNotArchived(access.status);
    if (input.ownerId) await this.refs.user(auth.organizationId, input.ownerId, 'ownerId');
    if (input.managerId) await this.refs.user(auth.organizationId, input.managerId, 'managerId');

    await this.prisma.$transaction(async (tx) => {
      await tx.project.update({
        where: { id: access.projectId },
        data: {
          ...input,
          startDate: parseDate(input.startDate),
          targetEndDate: parseDate(input.targetEndDate),
        },
      });
      if (input.managerId) {
        const managerRole = await this.roleByKey(auth.organizationId, 'project_manager', tx);
        await tx.projectMember.upsert({
          where: { projectId_userId: { projectId: access.projectId, userId: input.managerId } },
          update: { roleId: managerRole.id },
          create: {
            organizationId: auth.organizationId,
            projectId: access.projectId,
            userId: input.managerId,
            roleId: managerRole.id,
          },
        });
      }
      await this.record(
        tx,
        auth,
        meta,
        access.projectId,
        'project.updated',
        `Updated project ${access.key}`,
        {
          fields: Object.keys(input),
        },
      );
    });
    return this.get(auth, access.projectId, orgPermissions);
  }

  async archive(
    auth: AuthContext,
    idOrKey: string,
    orgPermissions: Set<PermissionKey>,
    meta: RequestMeta,
  ): Promise<ProjectDetail> {
    const access = await this.access.requireVisible(auth, idOrKey, orgPermissions);
    this.access.requirePermission(access, 'projects.archive');
    if (access.status === 'ARCHIVED')
      throw AppException.conflict('This project is already archived.');
    await this.prisma.$transaction(async (tx) => {
      await tx.project.update({
        where: { id: access.projectId },
        data: { status: 'ARCHIVED', archivedAt: new Date() },
      });
      await this.record(
        tx,
        auth,
        meta,
        access.projectId,
        'project.archived',
        `Archived project ${access.key}`,
      );
    });
    return this.get(auth, access.projectId, orgPermissions);
  }

  async restore(
    auth: AuthContext,
    idOrKey: string,
    orgPermissions: Set<PermissionKey>,
    meta: RequestMeta,
  ): Promise<ProjectDetail> {
    const access = await this.access.requireVisible(auth, idOrKey, orgPermissions);
    this.access.requirePermission(access, 'projects.archive');
    if (access.status !== 'ARCHIVED') throw AppException.conflict('This project is not archived.');
    await this.prisma.$transaction(async (tx) => {
      await tx.project.update({
        where: { id: access.projectId },
        data: { status: 'ACTIVE', archivedAt: null },
      });
      await this.record(
        tx,
        auth,
        meta,
        access.projectId,
        'project.restored',
        `Restored project ${access.key}`,
      );
    });
    return this.get(auth, access.projectId, orgPermissions);
  }

  async addMember(
    auth: AuthContext,
    idOrKey: string,
    input: AddProjectMemberInput,
    orgPermissions: Set<PermissionKey>,
    meta: RequestMeta,
  ): Promise<ProjectDetail> {
    const access = await this.access.requireVisible(auth, idOrKey, orgPermissions);
    this.access.requirePermission(access, 'projects.manage_members');
    this.assertNotArchived(access.status);
    await this.refs.user(auth.organizationId, input.userId, 'userId');
    const [role] = await this.refs.roles(auth.organizationId, [input.roleId], 'roleId');
    if (!role) throw AppException.validation([{ path: 'roleId', message: 'Choose a role' }]);
    this.permissions.assertCanGrant(
      orgPermissions,
      role.permissions.map((p) => p.permission.key as PermissionKey),
    );

    await this.prisma.$transaction(async (tx) => {
      await tx.projectMember.upsert({
        where: { projectId_userId: { projectId: access.projectId, userId: input.userId } },
        update: { roleId: input.roleId },
        create: {
          organizationId: auth.organizationId,
          projectId: access.projectId,
          userId: input.userId,
          roleId: input.roleId,
        },
      });
      await this.record(
        tx,
        auth,
        meta,
        access.projectId,
        'project.member.added',
        `Added a member to ${access.key}`,
        { userId: input.userId, roleId: input.roleId },
      );
    });
    return this.get(auth, access.projectId, orgPermissions);
  }

  async updateMember(
    auth: AuthContext,
    idOrKey: string,
    userId: string,
    input: UpdateProjectMemberInput,
    orgPermissions: Set<PermissionKey>,
    meta: RequestMeta,
  ): Promise<ProjectDetail> {
    const access = await this.access.requireVisible(auth, idOrKey, orgPermissions);
    this.access.requirePermission(access, 'projects.manage_members');
    this.assertNotArchived(access.status);
    const [role] = await this.refs.roles(auth.organizationId, [input.roleId], 'roleId');
    if (!role) throw AppException.validation([{ path: 'roleId', message: 'Choose a role' }]);
    this.permissions.assertCanGrant(
      orgPermissions,
      role.permissions.map((p) => p.permission.key as PermissionKey),
    );
    const existing = await this.prisma.projectMember.findUnique({
      where: { projectId_userId: { projectId: access.projectId, userId } },
    });
    if (!existing) throw AppException.notFound('This person is not a member of the project.');

    await this.prisma.$transaction(async (tx) => {
      await tx.projectMember.update({
        where: { id: existing.id },
        data: { roleId: input.roleId },
      });
      await this.record(
        tx,
        auth,
        meta,
        access.projectId,
        'project.member.updated',
        `Changed a member role on ${access.key}`,
        { userId, roleId: input.roleId },
      );
    });
    return this.get(auth, access.projectId, orgPermissions);
  }

  async removeMember(
    auth: AuthContext,
    idOrKey: string,
    userId: string,
    orgPermissions: Set<PermissionKey>,
    meta: RequestMeta,
  ): Promise<ProjectDetail> {
    const access = await this.access.requireVisible(auth, idOrKey, orgPermissions);
    this.access.requirePermission(access, 'projects.manage_members');
    this.assertNotArchived(access.status);
    const project = await this.prisma.project.findUniqueOrThrow({
      where: { id: access.projectId },
      select: { ownerId: true, managerId: true },
    });
    if (userId === project.ownerId || userId === project.managerId) {
      throw AppException.conflict(
        'Change the project owner or manager before removing this member.',
      );
    }
    await this.prisma.$transaction(async (tx) => {
      const removed = await tx.projectMember.deleteMany({
        where: { projectId: access.projectId, userId },
      });
      if (removed.count === 0)
        throw AppException.notFound('This person is not a member of the project.');
      await this.record(
        tx,
        auth,
        meta,
        access.projectId,
        'project.member.removed',
        `Removed a member from ${access.key}`,
        { userId },
      );
    });
    return this.get(auth, access.projectId, orgPermissions);
  }

  async addTeam(
    auth: AuthContext,
    idOrKey: string,
    input: AddProjectTeamInput,
    orgPermissions: Set<PermissionKey>,
    meta: RequestMeta,
  ): Promise<ProjectDetail> {
    const access = await this.access.requireVisible(auth, idOrKey, orgPermissions);
    this.access.requirePermission(access, 'projects.update');
    this.assertNotArchived(access.status);
    await this.refs.team(auth.organizationId, input.teamId, 'teamId');
    await this.prisma.$transaction(async (tx) => {
      await tx.projectTeam.upsert({
        where: { projectId_teamId: { projectId: access.projectId, teamId: input.teamId } },
        update: {},
        create: {
          organizationId: auth.organizationId,
          projectId: access.projectId,
          teamId: input.teamId,
        },
      });
      await this.record(
        tx,
        auth,
        meta,
        access.projectId,
        'project.team.added',
        `Linked a team to ${access.key}`,
        {
          teamId: input.teamId,
        },
      );
    });
    return this.get(auth, access.projectId, orgPermissions);
  }

  async removeTeam(
    auth: AuthContext,
    idOrKey: string,
    teamId: string,
    orgPermissions: Set<PermissionKey>,
    meta: RequestMeta,
  ): Promise<ProjectDetail> {
    const access = await this.access.requireVisible(auth, idOrKey, orgPermissions);
    this.access.requirePermission(access, 'projects.update');
    this.assertNotArchived(access.status);
    await this.prisma.$transaction(async (tx) => {
      const removed = await tx.projectTeam.deleteMany({
        where: { projectId: access.projectId, teamId },
      });
      if (removed.count === 0)
        throw AppException.notFound('This team is not linked to the project.');
      await this.record(
        tx,
        auth,
        meta,
        access.projectId,
        'project.team.removed',
        `Unlinked a team from ${access.key}`,
        { teamId },
      );
    });
    return this.get(auth, access.projectId, orgPermissions);
  }

  async createComponent(
    auth: AuthContext,
    idOrKey: string,
    input: CreateComponentInput,
    orgPermissions: Set<PermissionKey>,
    meta: RequestMeta,
  ): Promise<ProjectDetail> {
    const access = await this.access.requireVisible(auth, idOrKey, orgPermissions);
    this.access.requirePermission(access, 'projects.update');
    this.assertNotArchived(access.status);
    if (input.leadUserId) await this.refs.user(auth.organizationId, input.leadUserId, 'leadUserId');
    await this.assertComponentNameFree(access.projectId, input.name);
    await this.prisma.$transaction(async (tx) => {
      const created = await tx.projectComponent.create({
        data: {
          organizationId: auth.organizationId,
          projectId: access.projectId,
          name: input.name,
          description: input.description ?? null,
          leadUserId: input.leadUserId ?? null,
        },
      });
      await this.record(
        tx,
        auth,
        meta,
        access.projectId,
        'project.component.created',
        `Added component ${created.name} to ${access.key}`,
      );
    });
    return this.get(auth, access.projectId, orgPermissions);
  }

  async updateComponent(
    auth: AuthContext,
    idOrKey: string,
    componentId: string,
    input: UpdateComponentInput,
    orgPermissions: Set<PermissionKey>,
    meta: RequestMeta,
  ): Promise<ProjectDetail> {
    const access = await this.access.requireVisible(auth, idOrKey, orgPermissions);
    this.access.requirePermission(access, 'projects.update');
    this.assertNotArchived(access.status);
    const component = await this.prisma.projectComponent.findFirst({
      where: { id: componentId, projectId: access.projectId, organizationId: auth.organizationId },
    });
    if (!component) throw AppException.notFound('Component not found.');
    if (input.leadUserId) await this.refs.user(auth.organizationId, input.leadUserId, 'leadUserId');
    if (input.name && input.name.toLowerCase() !== component.name.toLowerCase()) {
      await this.assertComponentNameFree(access.projectId, input.name);
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.projectComponent.update({ where: { id: componentId }, data: input });
      await this.record(
        tx,
        auth,
        meta,
        access.projectId,
        'project.component.updated',
        `Updated a component on ${access.key}`,
      );
    });
    return this.get(auth, access.projectId, orgPermissions);
  }

  async createMilestone(
    auth: AuthContext,
    idOrKey: string,
    input: CreateMilestoneInput,
    orgPermissions: Set<PermissionKey>,
    meta: RequestMeta,
  ): Promise<ProjectDetail> {
    const access = await this.access.requireVisible(auth, idOrKey, orgPermissions);
    this.access.requirePermission(access, 'projects.update');
    this.assertNotArchived(access.status);
    await this.prisma.$transaction(async (tx) => {
      const created = await tx.milestone.create({
        data: {
          organizationId: auth.organizationId,
          projectId: access.projectId,
          name: input.name,
          description: input.description ?? null,
          dueDate: parseDate(input.dueDate) ?? null,
          status: input.status,
        },
      });
      await this.record(
        tx,
        auth,
        meta,
        access.projectId,
        'project.milestone.created',
        `Added milestone ${created.name} to ${access.key}`,
      );
    });
    return this.get(auth, access.projectId, orgPermissions);
  }

  async updateMilestone(
    auth: AuthContext,
    idOrKey: string,
    milestoneId: string,
    input: UpdateMilestoneInput,
    orgPermissions: Set<PermissionKey>,
    meta: RequestMeta,
  ): Promise<ProjectDetail> {
    const access = await this.access.requireVisible(auth, idOrKey, orgPermissions);
    this.access.requirePermission(access, 'projects.update');
    this.assertNotArchived(access.status);
    const milestone = await this.prisma.milestone.findFirst({
      where: { id: milestoneId, projectId: access.projectId, organizationId: auth.organizationId },
    });
    if (!milestone) throw AppException.notFound('Milestone not found.');
    await this.prisma.$transaction(async (tx) => {
      await tx.milestone.update({
        where: { id: milestoneId },
        data: { ...input, dueDate: parseDate(input.dueDate) },
      });
      await this.record(
        tx,
        auth,
        meta,
        access.projectId,
        'project.milestone.updated',
        `Updated a milestone on ${access.key}`,
      );
    });
    return this.get(auth, access.projectId, orgPermissions);
  }

  async activity(
    auth: AuthContext,
    idOrKey: string,
    orgPermissions: Set<PermissionKey>,
  ): Promise<ProjectActivityItem[]> {
    const access = await this.access.requireVisible(auth, idOrKey, orgPermissions);
    const rows = await this.prisma.projectActivity.findMany({
      where: { projectId: access.projectId, organizationId: auth.organizationId },
      orderBy: { createdAt: 'desc' },
      take: 50,
      select: {
        id: true,
        action: true,
        summary: true,
        createdAt: true,
        actor: { select: userRefSelect },
      },
    });
    return rows.map((row) => ({
      id: row.id,
      action: row.action,
      summary: row.summary,
      actor: row.actor ? toUserRef(row.actor) : null,
      createdAt: row.createdAt.toISOString(),
    }));
  }

  private async loadDetail(
    projectId: string,
    permissions: Set<PermissionKey>,
  ): Promise<ProjectDetail> {
    const row = await this.prisma.project.findUniqueOrThrow({
      where: { id: projectId },
      select: {
        ...listSelect,
        defaultWorkflowKey: true,
        defaultIssueTypes: true,
        archivedAt: true,
        createdAt: true,
        members: {
          orderBy: { user: { name: 'asc' } },
          select: {
            createdAt: true,
            user: { select: userRefSelect },
            role: { select: { id: true, key: true, name: true } },
          },
        },
        teams: {
          select: { team: { select: { id: true, name: true } } },
          orderBy: { team: { name: 'asc' } },
        },
        components: {
          orderBy: { name: 'asc' },
          select: {
            id: true,
            name: true,
            description: true,
            lead: { select: userRefSelect },
          },
        },
        milestones: {
          orderBy: [{ dueDate: 'asc' }, { name: 'asc' }],
          select: { id: true, name: true, description: true, dueDate: true, status: true },
        },
      },
    });
    return {
      ...toListItem(row),
      defaultWorkflowKey: row.defaultWorkflowKey,
      defaultIssueTypes: row.defaultIssueTypes,
      archivedAt: row.archivedAt?.toISOString() ?? null,
      createdAt: row.createdAt.toISOString(),
      members: row.members.map((member) => ({
        ...toUserRef(member.user),
        role: member.role,
        joinedAt: member.createdAt.toISOString(),
      })),
      teams: row.teams.map((item) => item.team),
      components: row.components.map((component) => ({
        id: component.id,
        name: component.name,
        description: component.description,
        lead: component.lead ? toUserRef(component.lead) : null,
      })),
      milestones: row.milestones.map((milestone) => ({
        id: milestone.id,
        name: milestone.name,
        description: milestone.description,
        dueDate: dateOnly(milestone.dueDate),
        status: milestone.status,
      })),
      permissions: [...permissions],
    };
  }

  private async record(
    tx: Prisma.TransactionClient,
    auth: AuthContext,
    meta: RequestMeta,
    projectId: string,
    action: string,
    summary: string,
    metadata: Prisma.InputJsonObject = {},
  ) {
    await tx.projectActivity.create({
      data: {
        organizationId: auth.organizationId,
        projectId,
        actorUserId: auth.userId,
        action,
        summary,
        metadata,
      },
    });
    await this.audit.record(
      {
        organizationId: auth.organizationId,
        actorUserId: auth.userId,
        action,
        resourceType: 'project',
        resourceId: projectId,
        meta,
        metadata,
      },
      tx,
    );
  }

  private assertNotArchived(status: string) {
    if (status === 'ARCHIVED') {
      throw AppException.conflict('Restore the project before making changes.');
    }
  }

  private async assertKeyFree(organizationId: string, key: string) {
    const clash = await this.prisma.project.findUnique({
      where: { organizationId_key: { organizationId, key } },
      select: { id: true },
    });
    if (clash) {
      throw AppException.conflict('A project with this key already exists.', [
        { path: 'key', message: 'Already in use' },
      ]);
    }
  }

  private async assertComponentNameFree(projectId: string, name: string) {
    const clash = await this.prisma.projectComponent.findFirst({
      where: { projectId, name: { equals: name, mode: 'insensitive' } },
      select: { id: true },
    });
    if (clash) {
      throw AppException.conflict('A component with this name already exists.', [
        { path: 'name', message: 'Already in use' },
      ]);
    }
  }

  private async roleByKey(
    organizationId: string,
    key: string,
    tx: Prisma.TransactionClient = this.prisma,
  ) {
    const role = await tx.role.findUnique({
      where: { organizationId_key: { organizationId, key } },
      select: { id: true },
    });
    if (!role) throw AppException.conflict(`The ${key} role is missing for this organization.`);
    return role;
  }

  private async defaultRoleForUser(organizationId: string, userId: string) {
    const assigned = await this.prisma.userRole.findFirst({
      where: { organizationId, userId },
      orderBy: { createdAt: 'asc' },
      select: { roleId: true },
    });
    if (assigned) return { id: assigned.roleId };
    return this.roleByKey(organizationId, 'employee');
  }
}
