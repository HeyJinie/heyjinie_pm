import { Injectable } from '@nestjs/common';
import type { TeamDetail, TeamListItem } from '@hey/shared-types';
import type { AddTeamMemberInput, CreateTeamInput, UpdateTeamInput } from '@hey/shared-validation';
import { AuditService } from '../audit/audit.service';
import type { AuthContext } from '../auth/auth-context';
import { AppException } from '../common/http/app-exception';
import type { RequestMeta } from '../common/http/request-context';
import { OrgRefsService } from '../common/tenancy/org-refs.service';
import { PrismaService } from '../prisma/prisma.service';
import { toUserRef, userRefSelect } from '../users/users.mapper';

const activeMember = { user: { deletedAt: null, status: { not: 'DEACTIVATED' as const } } };

const listSelect = {
  id: true,
  name: true,
  description: true,
  capacityMinutesPerWeek: true,
  isActive: true,
  lead: { select: userRefSelect },
  _count: { select: { members: { where: activeMember } } },
} as const;

type ListRow = {
  id: string;
  name: string;
  description: string | null;
  capacityMinutesPerWeek: number | null;
  isActive: boolean;
  lead: { id: string; name: string; email: string; avatarUrl: string | null } | null;
  _count: { members: number };
};

const toListItem = (row: ListRow): TeamListItem => ({
  id: row.id,
  name: row.name,
  description: row.description,
  capacityMinutesPerWeek: row.capacityMinutesPerWeek,
  isActive: row.isActive,
  lead: row.lead ? toUserRef(row.lead) : null,
  memberCount: row._count.members,
});

@Injectable()
export class TeamsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly refs: OrgRefsService,
    private readonly audit: AuditService,
  ) {}

  async list(auth: AuthContext): Promise<TeamListItem[]> {
    const rows = await this.prisma.team.findMany({
      where: { organizationId: auth.organizationId },
      orderBy: [{ isActive: 'desc' }, { name: 'asc' }],
      select: listSelect,
    });
    return rows.map(toListItem);
  }

  async get(auth: AuthContext, id: string): Promise<TeamDetail> {
    const row = await this.prisma.team.findFirst({
      where: { id, organizationId: auth.organizationId },
      select: {
        ...listSelect,
        members: {
          where: { user: { deletedAt: null } },
          orderBy: { user: { name: 'asc' } },
          select: {
            teamRole: true,
            joinedAt: true,
            user: { select: { ...userRefSelect, status: true } },
          },
        },
      },
    });
    if (!row) throw AppException.notFound('Team not found.');
    return {
      ...toListItem(row),
      members: row.members.map((m) => ({
        ...toUserRef(m.user),
        status: m.user.status,
        teamRole: m.teamRole,
        joinedAt: m.joinedAt.toISOString(),
      })),
    };
  }

  async create(auth: AuthContext, input: CreateTeamInput, meta: RequestMeta): Promise<TeamDetail> {
    if (input.leadUserId) await this.refs.user(auth.organizationId, input.leadUserId, 'leadUserId');
    await this.assertNameFree(auth, input.name);
    const team = await this.prisma.$transaction(async (tx) => {
      const created = await tx.team.create({
        data: {
          organizationId: auth.organizationId,
          name: input.name,
          description: input.description ?? null,
          leadUserId: input.leadUserId ?? null,
          capacityMinutesPerWeek: input.capacityMinutesPerWeek ?? null,
        },
        select: { id: true },
      });
      // The lead is a member of their own team.
      if (input.leadUserId) {
        await tx.teamMember.create({
          data: {
            organizationId: auth.organizationId,
            teamId: created.id,
            userId: input.leadUserId,
            teamRole: 'Lead',
          },
        });
      }
      await this.audit.record(
        {
          organizationId: auth.organizationId,
          actorUserId: auth.userId,
          action: 'team.created',
          resourceType: 'team',
          resourceId: created.id,
          meta,
          metadata: { name: input.name },
        },
        tx,
      );
      return created;
    });
    return this.get(auth, team.id);
  }

  async update(
    auth: AuthContext,
    id: string,
    input: UpdateTeamInput,
    meta: RequestMeta,
  ): Promise<TeamDetail> {
    const existing = await this.findInOrg(auth, id);
    if (input.leadUserId) await this.refs.user(auth.organizationId, input.leadUserId, 'leadUserId');
    if (input.name && input.name.toLowerCase() !== existing.name.toLowerCase()) {
      await this.assertNameFree(auth, input.name);
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.team.update({ where: { id }, data: input });
      if (input.leadUserId) {
        await tx.teamMember.upsert({
          where: { teamId_userId: { teamId: id, userId: input.leadUserId } },
          update: {},
          create: {
            organizationId: auth.organizationId,
            teamId: id,
            userId: input.leadUserId,
            teamRole: 'Lead',
          },
        });
      }
      await this.audit.record(
        {
          organizationId: auth.organizationId,
          actorUserId: auth.userId,
          action: 'team.updated',
          resourceType: 'team',
          resourceId: id,
          meta,
          metadata: { fields: Object.keys(input) },
        },
        tx,
      );
    });
    return this.get(auth, id);
  }

  async addMember(
    auth: AuthContext,
    teamId: string,
    input: AddTeamMemberInput,
    meta: RequestMeta,
  ): Promise<TeamDetail> {
    await this.findInOrg(auth, teamId);
    await this.refs.user(auth.organizationId, input.userId, 'userId');
    await this.prisma.$transaction(async (tx) => {
      await tx.teamMember.upsert({
        where: { teamId_userId: { teamId, userId: input.userId } },
        update: { teamRole: input.teamRole ?? null },
        create: {
          organizationId: auth.organizationId,
          teamId,
          userId: input.userId,
          teamRole: input.teamRole ?? null,
        },
      });
      await this.audit.record(
        {
          organizationId: auth.organizationId,
          actorUserId: auth.userId,
          action: 'team.member.added',
          resourceType: 'team',
          resourceId: teamId,
          meta,
          metadata: { userId: input.userId },
        },
        tx,
      );
    });
    return this.get(auth, teamId);
  }

  async removeMember(
    auth: AuthContext,
    teamId: string,
    userId: string,
    meta: RequestMeta,
  ): Promise<TeamDetail> {
    const team = await this.findInOrg(auth, teamId);
    if (team.leadUserId === userId) {
      throw AppException.conflict('Choose a different team lead before removing this member.');
    }
    await this.prisma.$transaction(async (tx) => {
      const removed = await tx.teamMember.deleteMany({ where: { teamId, userId } });
      if (removed.count === 0)
        throw AppException.notFound('This person is not a member of the team.');
      await this.audit.record(
        {
          organizationId: auth.organizationId,
          actorUserId: auth.userId,
          action: 'team.member.removed',
          resourceType: 'team',
          resourceId: teamId,
          meta,
          metadata: { userId },
        },
        tx,
      );
    });
    return this.get(auth, teamId);
  }

  private async findInOrg(auth: AuthContext, id: string) {
    const team = await this.prisma.team.findFirst({
      where: { id, organizationId: auth.organizationId },
      select: { id: true, name: true, leadUserId: true },
    });
    if (!team) throw AppException.notFound('Team not found.');
    return team;
  }

  private async assertNameFree(auth: AuthContext, name: string): Promise<void> {
    const clash = await this.prisma.team.findFirst({
      where: { organizationId: auth.organizationId, name: { equals: name, mode: 'insensitive' } },
      select: { id: true },
    });
    if (clash) {
      throw AppException.conflict('A team with this name already exists.', [
        { path: 'name', message: 'Already in use' },
      ]);
    }
  }
}
