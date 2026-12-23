import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type {
  DashboardActivityItem,
  DashboardSprintProgress,
  DashboardSummary,
  DashboardTeamWorkload,
  MyWorkHome,
  PermissionKey,
  ProjectListItem,
  WorkTicketItem,
} from '@hey/shared-types';
import { toSkipTake, type MyWorkQuery } from '@hey/shared-validation';
import type { AuthContext } from '../auth/auth-context';
import { addCalendarDays, calendarDateInZone, utcDateOnly } from '../common/dates';
import { Paginated } from '../common/http/paginated';
import { PrismaService } from '../prisma/prisma.service';
import { ProjectAccessService } from '../projects/project-access.service';
import { toUserRef, userRefSelect } from '../users/users.mapper';

const LIST_LIMIT = 8;
const ACTIVITY_LIMIT = 12;
const UPCOMING_DAYS = 7;

const statusSelect = {
  id: true,
  key: true,
  name: true,
  category: true,
  position: true,
  isInitial: true,
} as const;

const workSelect = {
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
  project: { select: { id: true, key: true, name: true } },
} as const;

const dateOnly = (value: Date | null) => (value ? value.toISOString().slice(0, 10) : null);

@Injectable()
export class DashboardService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: ProjectAccessService,
  ) {}

  async summary(auth: AuthContext, orgPermissions: Set<PermissionKey>): Promise<DashboardSummary> {
    const scope = await this.ticketScope(auth, orgPermissions);
    const today = await this.today(auth.organizationId);
    const weekEnd = addCalendarDays(today, UPCOMING_DAYS);
    const open = { ...scope, status: { category: { not: 'DONE' as const } } };
    const assignedWhere: Prisma.TicketWhereInput = { ...open, assigneeId: auth.userId };
    const overdueWhere: Prisma.TicketWhereInput = {
      ...assignedWhere,
      dueDate: { lt: utcDateOnly(today) },
    };
    const upcomingWhere: Prisma.TicketWhereInput = {
      ...assignedWhere,
      dueDate: { gte: utcDateOnly(today), lte: utcDateOnly(weekEnd) },
    };

    const canReadTickets = orgPermissions.has('tickets.read');
    const [
      assignedCount,
      overdueCount,
      upcomingCount,
      assigned,
      overdue,
      upcoming,
      activeProjects,
      recentActivity,
      sprintProgress,
      teamWorkload,
    ] = await Promise.all([
      canReadTickets ? this.prisma.ticket.count({ where: assignedWhere }) : 0,
      canReadTickets ? this.prisma.ticket.count({ where: overdueWhere }) : 0,
      canReadTickets ? this.prisma.ticket.count({ where: upcomingWhere }) : 0,
      canReadTickets
        ? this.prisma.ticket.findMany({
            where: assignedWhere,
            orderBy: [{ dueDate: 'asc' }, { updatedAt: 'desc' }],
            take: LIST_LIMIT,
            select: workSelect,
          })
        : [],
      canReadTickets
        ? this.prisma.ticket.findMany({
            where: overdueWhere,
            orderBy: [{ dueDate: 'asc' }, { updatedAt: 'desc' }],
            take: LIST_LIMIT,
            select: workSelect,
          })
        : [],
      canReadTickets
        ? this.prisma.ticket.findMany({
            where: upcomingWhere,
            orderBy: [{ dueDate: 'asc' }, { updatedAt: 'desc' }],
            take: LIST_LIMIT,
            select: workSelect,
          })
        : [],
      this.activeProjects(auth, orgPermissions),
      canReadTickets ? this.recentActivity(auth, orgPermissions) : [],
      canReadTickets ? this.sprintProgress(auth, orgPermissions) : [],
      this.teamWorkload(auth, orgPermissions),
    ]);

    return {
      counts: {
        assigned: assignedCount,
        overdue: overdueCount,
        upcoming: upcomingCount,
        activeProjects: activeProjects.total,
      },
      assigned: assigned.map((row) => this.toWorkItem(row)),
      overdue: overdue.map((row) => this.toWorkItem(row)),
      upcoming: upcoming.map((row) => this.toWorkItem(row)),
      activeProjects: activeProjects.items,
      recentActivity,
      sprintProgress,
      teamWorkload,
    };
  }

  async myWorkHome(auth: AuthContext, orgPermissions: Set<PermissionKey>): Promise<MyWorkHome> {
    const scope = await this.ticketScope(auth, orgPermissions);
    const org = await this.prisma.organization.findUniqueOrThrow({
      where: { id: auth.organizationId },
      select: { timezone: true },
    });
    const today = calendarDateInZone(org.timezone);
    const weekStart = addCalendarDays(today, -6);
    const monthEnd = addCalendarDays(today, 30);
    const canReadTickets = orgPermissions.has('tickets.read');
    const [views, logs, assigned] = await Promise.all([
      canReadTickets
        ? this.prisma.ticketView.findMany({
            where: {
              organizationId: auth.organizationId,
              userId: auth.userId,
              ticket: { ...scope },
            },
            orderBy: { viewedAt: 'desc' },
            take: LIST_LIMIT,
            select: { ticket: { select: workSelect } },
          })
        : [],
      orgPermissions.has('worklogs.read_self')
        ? this.prisma.worklog.findMany({
            where: {
              organizationId: auth.organizationId,
              userId: auth.userId,
              deletedAt: null,
              startedAt: { gte: new Date(Date.now() - 8 * 24 * 60 * 60 * 1000) },
            },
            select: { minutes: true, startedAt: true },
          })
        : [],
      canReadTickets
        ? this.prisma.ticket.findMany({
            where: {
              ...scope,
              assigneeId: auth.userId,
              status: { category: { not: 'DONE' } },
              dueDate: { gte: utcDateOnly(today), lte: utcDateOnly(monthEnd) },
            },
            orderBy: [{ dueDate: 'asc' }, { updatedAt: 'desc' }],
            take: 20,
            select: workSelect,
          })
        : [],
    ]);
    const estimate = canReadTickets
      ? await this.prisma.ticket.aggregate({
          where: { ...scope, assigneeId: auth.userId, status: { category: { not: 'DONE' } } },
          _sum: { estimateMinutes: true },
        })
      : { _sum: { estimateMinutes: 0 } };
    const todayMinutes = logs
      .filter((row) => calendarDateInZone(org.timezone, row.startedAt) === today)
      .reduce((sum, row) => sum + row.minutes, 0);
    const weekMinutes = logs
      .filter((row) => calendarDateInZone(org.timezone, row.startedAt) >= weekStart)
      .reduce((sum, row) => sum + row.minutes, 0);
    return {
      recentlyViewed: views.map((row) => this.toWorkItem(row.ticket)),
      worklogSummary: {
        todayMinutes,
        weekMinutes,
        estimateMinutes: estimate._sum.estimateMinutes ?? 0,
      },
      calendar: assigned.map((row) => this.toWorkItem(row)),
    };
  }

  async myWork(
    auth: AuthContext,
    query: MyWorkQuery,
    orgPermissions: Set<PermissionKey>,
  ): Promise<Paginated<WorkTicketItem>> {
    if (!orgPermissions.has('tickets.read')) {
      return new Paginated([], { ...query, totalItems: 0 });
    }
    const scope = await this.ticketScope(auth, orgPermissions);
    const where: Prisma.TicketWhereInput = {
      ...scope,
      ...(query.includeDone ? {} : { status: { category: { not: 'DONE' } } }),
      ...(query.tab === 'assigned' ? { assigneeId: auth.userId } : {}),
      ...(query.tab === 'reported' ? { reporterId: auth.userId } : {}),
      ...(query.tab === 'watching' ? { watchers: { some: { userId: auth.userId } } } : {}),
    };
    const orderBy: Prisma.TicketOrderByWithRelationInput[] = [
      { [query.sort.field]: query.sort.direction },
      { id: 'asc' },
    ];
    const [rows, totalItems] = await this.prisma.$transaction([
      this.prisma.ticket.findMany({ where, orderBy, select: workSelect, ...toSkipTake(query) }),
      this.prisma.ticket.count({ where }),
    ]);
    return new Paginated(
      rows.map((row) => this.toWorkItem(row)),
      { ...query, totalItems },
    );
  }

  private async ticketScope(
    auth: AuthContext,
    orgPermissions: Set<PermissionKey>,
  ): Promise<Prisma.TicketWhereInput> {
    return {
      organizationId: auth.organizationId,
      deletedAt: null,
      project: await this.access.visibleProjectsWhere(auth, orgPermissions),
    };
  }

  private async today(organizationId: string): Promise<string> {
    const org = await this.prisma.organization.findUniqueOrThrow({
      where: { id: organizationId },
      select: { timezone: true },
    });
    return calendarDateInZone(org.timezone);
  }

  private async activeProjects(
    auth: AuthContext,
    orgPermissions: Set<PermissionKey>,
  ): Promise<{ items: ProjectListItem[]; total: number }> {
    if (!orgPermissions.has('projects.read')) return { items: [], total: 0 };
    const where: Prisma.ProjectWhereInput = {
      AND: [
        await this.access.visibleProjectsWhere(auth, orgPermissions),
        { status: { in: ['PLANNING', 'ACTIVE', 'ON_HOLD'] } },
      ],
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.project.findMany({
        where,
        orderBy: { updatedAt: 'desc' },
        take: 6,
        select: {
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
        },
      }),
      this.prisma.project.count({ where }),
    ]);
    return {
      total,
      items: rows.map((row) => ({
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
      })),
    };
  }

  private async recentActivity(
    auth: AuthContext,
    orgPermissions: Set<PermissionKey>,
  ): Promise<DashboardActivityItem[]> {
    const rows = await this.prisma.ticketActivity.findMany({
      where: {
        organizationId: auth.organizationId,
        ticket: {
          deletedAt: null,
          project: await this.access.visibleProjectsWhere(auth, orgPermissions),
        },
      },
      orderBy: { createdAt: 'desc' },
      take: ACTIVITY_LIMIT,
      select: {
        id: true,
        action: true,
        summary: true,
        createdAt: true,
        actor: { select: userRefSelect },
        ticket: { select: { key: true, project: { select: { key: true } } } },
      },
    });
    return rows.map((row) => ({
      id: row.id,
      action: row.action,
      summary: row.summary,
      actor: row.actor ? toUserRef(row.actor) : null,
      createdAt: row.createdAt.toISOString(),
      ticketKey: row.ticket.key,
      projectKey: row.ticket.project.key,
    }));
  }

  private async sprintProgress(
    auth: AuthContext,
    orgPermissions: Set<PermissionKey>,
  ): Promise<DashboardSprintProgress[]> {
    const sprints = await this.prisma.sprint.findMany({
      where: {
        organizationId: auth.organizationId,
        status: 'ACTIVE',
        project: await this.access.visibleProjectsWhere(auth, orgPermissions),
      },
      orderBy: { startedAt: 'desc' },
      take: 6,
      select: {
        id: true,
        name: true,
        committedPoints: true,
        project: { select: { key: true, name: true } },
        tickets: {
          where: { removedAt: null, ticket: { deletedAt: null } },
          select: {
            ticket: { select: { storyPoints: true, status: { select: { category: true } } } },
          },
        },
      },
    });
    return sprints.map((sprint) => {
      const done = sprint.tickets.filter((item) => item.ticket.status.category === 'DONE');
      const completedPoints = done.reduce(
        (sum, item) => sum + Number(item.ticket.storyPoints ?? 0),
        0,
      );
      return {
        sprintId: sprint.id,
        name: sprint.name,
        projectKey: sprint.project.key,
        projectName: sprint.project.name,
        totalTickets: sprint.tickets.length,
        doneTickets: done.length,
        committedPoints: String(sprint.committedPoints ?? 0),
        completedPoints: completedPoints.toFixed(2).replace(/\.00$/, ''),
      };
    });
  }

  private async teamWorkload(
    auth: AuthContext,
    orgPermissions: Set<PermissionKey>,
  ): Promise<DashboardTeamWorkload[]> {
    if (!orgPermissions.has('tickets.read')) return [];
    const memberships = await this.prisma.teamMember.findMany({
      where: { organizationId: auth.organizationId, userId: auth.userId },
      select: {
        team: {
          select: {
            id: true,
            name: true,
            members: {
              select: { user: { select: userRefSelect } },
            },
          },
        },
      },
    });
    const scope = await this.ticketScope(auth, orgPermissions);
    const result: DashboardTeamWorkload[] = [];
    for (const membership of memberships) {
      const members = [];
      for (const member of membership.team.members) {
        const openTickets = await this.prisma.ticket.count({
          where: {
            ...scope,
            assigneeId: member.user.id,
            status: { category: { not: 'DONE' } },
          },
        });
        members.push({ user: toUserRef(member.user), openTickets });
      }
      result.push({
        teamId: membership.team.id,
        teamName: membership.team.name,
        members: members.sort((a, b) => b.openTickets - a.openTickets),
      });
    }
    return result;
  }

  private toWorkItem(row: {
    id: string;
    key: string;
    ticketNumber: number;
    title: string;
    type: WorkTicketItem['type'];
    priority: WorkTicketItem['priority'];
    dueDate: Date | null;
    updatedAt: Date;
    status: WorkTicketItem['status'];
    reporter: { id: string; name: string; email: string; avatarUrl: string | null };
    assignee: { id: string; name: string; email: string; avatarUrl: string | null } | null;
    labels: { label: { id: string; name: string; color: string } }[];
    project: { id: string; key: string; name: string };
  }): WorkTicketItem {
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
      project: row.project,
    };
  }
}
