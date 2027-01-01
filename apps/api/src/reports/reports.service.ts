import { Injectable } from '@nestjs/common';
import type {
  OrganizationReport,
  PermissionKey,
  ProjectReport,
  SprintOverview,
  SprintOverviewItem,
  TeamReport,
} from '@hey/shared-types';
import type { AuthContext } from '../auth/auth-context';
import { AppException } from '../common/http/app-exception';
import { PrismaService } from '../prisma/prisma.service';
import { ProjectAccessService } from '../projects/project-access.service';

@Injectable()
export class ReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly projects: ProjectAccessService,
  ) {}

  async organization(
    auth: AuthContext,
    orgPermissions: Set<PermissionKey>,
  ): Promise<OrganizationReport> {
    if (
      !orgPermissions.has('reports.read_organization') &&
      !orgPermissions.has('reports.read_project')
    ) {
      throw AppException.forbidden();
    }
    const visible = await this.projects.visibleProjectsWhere(auth, orgPermissions);
    const [projectCount, openTickets, doneTickets, overdueTickets, logged] = await Promise.all([
      this.prisma.project.count({ where: visible }),
      this.prisma.ticket.count({
        where: {
          organizationId: auth.organizationId,
          deletedAt: null,
          status: { category: { not: 'DONE' } },
          project: visible,
        },
      }),
      this.prisma.ticket.count({
        where: {
          organizationId: auth.organizationId,
          deletedAt: null,
          status: { category: 'DONE' },
          project: visible,
        },
      }),
      this.prisma.ticket.count({
        where: {
          organizationId: auth.organizationId,
          deletedAt: null,
          dueDate: { lt: new Date() },
          status: { category: { not: 'DONE' } },
          project: visible,
        },
      }),
      this.prisma.worklog.aggregate({
        where: { organizationId: auth.organizationId, deletedAt: null },
        _sum: { minutes: true },
      }),
    ]);
    return {
      projectCount,
      openTickets,
      doneTickets,
      overdueTickets,
      loggedMinutes: logged._sum.minutes ?? 0,
    };
  }

  /** Every sprint with its ticket counts per person. Organization reporting only. */
  async sprintOverview(
    auth: AuthContext,
    orgPermissions: Set<PermissionKey>,
  ): Promise<SprintOverview> {
    if (!orgPermissions.has('reports.read_organization')) throw AppException.forbidden();
    const sprints = await this.prisma.sprint.findMany({
      where: { organizationId: auth.organizationId },
      orderBy: [{ startDate: 'desc' }, { createdAt: 'desc' }],
      take: 60,
      select: {
        id: true,
        name: true,
        status: true,
        startDate: true,
        endDate: true,
        project: { select: { id: true, key: true, name: true } },
        tickets: {
          where: { removedAt: null, ticket: { deletedAt: null } },
          select: {
            ticket: {
              select: {
                status: { select: { category: true } },
                assignee: { select: { id: true, name: true, email: true, avatarUrl: true } },
              },
            },
          },
        },
      },
    });

    const items: SprintOverviewItem[] = sprints.map((sprint) => {
      const perPerson = new Map<string, SprintOverviewItem['assignees'][number]>();
      let done = 0;
      let unassigned = 0;
      for (const { ticket } of sprint.tickets) {
        const isDone = ticket.status.category === 'DONE';
        if (isDone) done += 1;
        if (!ticket.assignee) {
          unassigned += 1;
          continue;
        }
        const row = perPerson.get(ticket.assignee.id) ?? {
          user: ticket.assignee,
          total: 0,
          done: 0,
        };
        row.total += 1;
        if (isDone) row.done += 1;
        perPerson.set(ticket.assignee.id, row);
      }
      return {
        id: sprint.id,
        name: sprint.name,
        status: sprint.status,
        project: sprint.project,
        startDate: sprint.startDate?.toISOString().slice(0, 10) ?? null,
        endDate: sprint.endDate?.toISOString().slice(0, 10) ?? null,
        totalTickets: sprint.tickets.length,
        doneTickets: done,
        unassignedTickets: unassigned,
        assignees: [...perPerson.values()].sort((a, b) => b.total - a.total),
      };
    });

    return {
      sprints: items,
      totals: {
        sprints: items.length,
        tickets: items.reduce((sum, item) => sum + item.totalTickets, 0),
        doneTickets: items.reduce((sum, item) => sum + item.doneTickets, 0),
        unassignedTickets: items.reduce((sum, item) => sum + item.unassignedTickets, 0),
      },
    };
  }

  async project(
    auth: AuthContext,
    projectIdOrKey: string,
    orgPermissions: Set<PermissionKey>,
  ): Promise<ProjectReport> {
    if (
      !orgPermissions.has('reports.read_project') &&
      !orgPermissions.has('reports.read_organization')
    ) {
      throw AppException.forbidden();
    }
    const access = await this.projects.requireVisible(auth, projectIdOrKey, orgPermissions);
    const project = await this.prisma.project.findUniqueOrThrow({
      where: { id: access.projectId },
      select: { id: true, key: true, name: true },
    });
    const tickets = await this.prisma.ticket.findMany({
      where: { projectId: access.projectId, deletedAt: null },
      include: {
        status: true,
        worklogs: { where: { deletedAt: null } },
        statusHistory: { orderBy: { createdAt: 'asc' }, include: { toStatus: true } },
      },
    });
    const done = tickets.filter((ticket) => ticket.status.category === 'DONE');
    const lead: number[] = [];
    const cycle: number[] = [];
    for (const ticket of done) {
      const finished =
        ticket.statusHistory.find((item) => item.toStatus.category === 'DONE')?.createdAt ??
        ticket.updatedAt;
      const started =
        ticket.statusHistory.find((item) => item.toStatus.category === 'IN_PROGRESS')?.createdAt ??
        ticket.createdAt;
      lead.push((finished.getTime() - ticket.createdAt.getTime()) / 36e5);
      cycle.push((finished.getTime() - started.getTime()) / 36e5);
    }
    return {
      project,
      openTickets: tickets.length - done.length,
      doneTickets: done.length,
      cycleTimeHours: cycle.length ? round(cycle.reduce((a, b) => a + b, 0) / cycle.length) : null,
      leadTimeHours: lead.length ? round(lead.reduce((a, b) => a + b, 0) / lead.length) : null,
      defects: tickets.filter((ticket) => ticket.type === 'BUG').length,
      estimateMinutes: tickets.reduce((sum, ticket) => sum + (ticket.estimateMinutes ?? 0), 0),
      actualMinutes: tickets.reduce(
        (sum, ticket) => sum + ticket.worklogs.reduce((inner, log) => inner + log.minutes, 0),
        0,
      ),
    };
  }

  async team(
    auth: AuthContext,
    teamId: string,
    orgPermissions: Set<PermissionKey>,
  ): Promise<TeamReport> {
    if (!orgPermissions.has('reports.read_project') && !orgPermissions.has('worklogs.read_team')) {
      throw AppException.forbidden();
    }
    const team = await this.prisma.team.findFirst({
      where: { id: teamId, organizationId: auth.organizationId },
      include: { members: { include: { user: { select: { id: true, name: true } } } } },
    });
    if (!team) throw AppException.notFound('Team not found.');
    const members = [];
    for (const member of team.members) {
      const [assignedOpen, completed, logged, estimates] = await Promise.all([
        this.prisma.ticket.count({
          where: {
            assigneeId: member.userId,
            deletedAt: null,
            status: { category: { not: 'DONE' } },
          },
        }),
        this.prisma.ticket.count({
          where: { assigneeId: member.userId, deletedAt: null, status: { category: 'DONE' } },
        }),
        this.prisma.worklog.aggregate({
          where: { userId: member.userId, deletedAt: null },
          _sum: { minutes: true },
        }),
        this.prisma.ticket.aggregate({
          where: { assigneeId: member.userId, deletedAt: null },
          _sum: { estimateMinutes: true },
        }),
      ]);
      members.push({
        user: member.user,
        assignedOpen,
        completed,
        loggedMinutes: logged._sum.minutes ?? 0,
        estimateMinutes: estimates._sum.estimateMinutes ?? 0,
      });
    }
    return { team: { id: team.id, name: team.name }, members };
  }

  async employee(auth: AuthContext, userId: string, orgPermissions: Set<PermissionKey>) {
    if (
      userId !== auth.userId &&
      !orgPermissions.has('reports.read_project') &&
      !orgPermissions.has('worklogs.read_team')
    ) {
      throw AppException.forbidden();
    }
    const user = await this.prisma.user.findFirst({
      where: { id: userId, organizationId: auth.organizationId },
      select: { id: true, name: true },
    });
    if (!user) throw AppException.notFound('Employee not found.');
    const [assignedOpen, completed, logged] = await Promise.all([
      this.prisma.ticket.count({
        where: { assigneeId: userId, deletedAt: null, status: { category: { not: 'DONE' } } },
      }),
      this.prisma.ticket.count({
        where: { assigneeId: userId, deletedAt: null, status: { category: 'DONE' } },
      }),
      this.prisma.worklog.aggregate({
        where: { userId, deletedAt: null },
        _sum: { minutes: true },
      }),
    ]);
    return {
      user,
      assignedOpen,
      completed,
      loggedMinutes: logged._sum.minutes ?? 0,
      note: 'Raw counts only. This is not a ranking.',
    };
  }

  toCsv(report: OrganizationReport | ProjectReport): string {
    return `${Object.entries(report)
      .map(([key, value]) => `${key},${typeof value === 'object' ? JSON.stringify(value) : value}`)
      .join('\n')}\n`;
  }

  toPdf(title: string, body: string): Buffer {
    const text = `${title}\n\n${body}`.replace(/[()\\]/g, ' ');
    const stream = `BT /F1 12 Tf 50 750 Td (${text.slice(0, 800)}) Tj ET`;
    const objects = [
      '1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj',
      '2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj',
      '3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj',
      `4 0 obj << /Length ${stream.length} >> stream\n${stream}\nendstream endobj`,
      '5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj',
    ];
    let offset = 9;
    const xref = ['xref', '0 6', '0000000000 65535 f '];
    const chunks = ['%PDF-1.1\n'];
    for (const object of objects) {
      xref.push(`${String(offset).padStart(10, '0')} 00000 n `);
      chunks.push(`${object}\n`);
      offset += object.length + 1;
    }
    const xrefStart = offset;
    chunks.push(
      `${xref.join('\n')}\ntrailer << /Size 6 /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF`,
    );
    return Buffer.from(chunks.join(''), 'utf8');
  }
}

function round(value: number): number {
  return Math.round(value * 10) / 10;
}
