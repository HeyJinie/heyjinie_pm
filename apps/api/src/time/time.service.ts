import { Injectable } from '@nestjs/common';
import type {
  ActiveTimerItem,
  PermissionKey,
  TimesheetReport,
  WorklogItem,
} from '@hey/shared-types';
import type {
  ApproveWorklogInput,
  CreateWorklogInput,
  StartTimerInput,
  TimesheetQuery,
  UpdateWorklogInput,
} from '@hey/shared-validation';
import { AuditService } from '../audit/audit.service';
import type { AuthContext } from '../auth/auth-context';
import { AppException } from '../common/http/app-exception';
import type { RequestMeta } from '../common/http/request-context';
import { PrismaService } from '../prisma/prisma.service';
import { TicketAccessService } from '../tickets/ticket-access.service';
import { toUserRef, userRefSelect } from '../users/users.mapper';

const ABANDONED_MS = 12 * 60 * 60 * 1000;

@Injectable()
export class TimeService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tickets: TicketAccessService,
    private readonly audit: AuditService,
  ) {}

  async listForTicket(
    auth: AuthContext,
    ticketIdOrKey: string,
    orgPermissions: Set<PermissionKey>,
  ): Promise<WorklogItem[]> {
    const access = await this.tickets.requireVisible(auth, ticketIdOrKey, orgPermissions);
    const canTeam =
      orgPermissions.has('worklogs.read_team') || access.permissions.has('worklogs.read_team');
    const rows = await this.prisma.worklog.findMany({
      where: {
        organizationId: auth.organizationId,
        ticketId: access.ticketId,
        deletedAt: null,
        ...(canTeam || orgPermissions.has('worklogs.read_self')
          ? canTeam
            ? {}
            : { userId: auth.userId }
          : { userId: auth.userId }),
      },
      include: {
        user: { select: userRefSelect },
        ticket: { select: { id: true, key: true, title: true } },
      },
      orderBy: { startedAt: 'desc' },
    });
    return rows.map((row) => this.toItem(row));
  }

  async create(
    auth: AuthContext,
    input: CreateWorklogInput,
    orgPermissions: Set<PermissionKey>,
    meta: RequestMeta,
  ): Promise<WorklogItem> {
    if (!orgPermissions.has('worklogs.create')) throw AppException.forbidden();
    const access = await this.tickets.requireVisible(auth, input.ticketId, orgPermissions);
    const created = await this.prisma.worklog.create({
      data: {
        organizationId: auth.organizationId,
        ticketId: access.ticketId,
        userId: auth.userId,
        startedAt: new Date(input.startedAt),
        minutes: input.minutes,
        description: input.description,
        source: 'MANUAL',
      },
      include: {
        user: { select: userRefSelect },
        ticket: { select: { id: true, key: true, title: true } },
      },
    });
    await this.audit.record({
      organizationId: auth.organizationId,
      actorUserId: auth.userId,
      action: 'worklog.created',
      resourceType: 'worklog',
      resourceId: created.id,
      meta,
      metadata: { ticketId: access.ticketId, minutes: input.minutes },
    });
    return this.toItem(created);
  }

  async update(
    auth: AuthContext,
    id: string,
    input: UpdateWorklogInput,
    meta: RequestMeta,
  ): Promise<WorklogItem> {
    const row = await this.requireOwn(auth, id);
    if (row.approval === 'APPROVED')
      throw AppException.conflict('Approved worklogs cannot be edited.');
    const updated = await this.prisma.worklog.update({
      where: { id },
      data: {
        startedAt: input.startedAt ? new Date(input.startedAt) : undefined,
        minutes: input.minutes,
        description: input.description,
      },
      include: {
        user: { select: userRefSelect },
        ticket: { select: { id: true, key: true, title: true } },
      },
    });
    await this.audit.record({
      organizationId: auth.organizationId,
      actorUserId: auth.userId,
      action: 'worklog.updated',
      resourceType: 'worklog',
      resourceId: id,
      meta,
    });
    return this.toItem(updated);
  }

  async approve(
    auth: AuthContext,
    id: string,
    input: ApproveWorklogInput,
    orgPermissions: Set<PermissionKey>,
    meta: RequestMeta,
  ): Promise<WorklogItem> {
    if (!orgPermissions.has('worklogs.approve')) throw AppException.forbidden();
    const row = await this.prisma.worklog.findFirst({
      where: { id, organizationId: auth.organizationId, deletedAt: null },
    });
    if (!row) throw AppException.notFound('Worklog not found.');
    const updated = await this.prisma.worklog.update({
      where: { id },
      data: { approval: input.approval },
      include: {
        user: { select: userRefSelect },
        ticket: { select: { id: true, key: true, title: true } },
      },
    });
    await this.audit.record({
      organizationId: auth.organizationId,
      actorUserId: auth.userId,
      action: 'worklog.approved',
      resourceType: 'worklog',
      resourceId: id,
      meta,
      metadata: { approval: input.approval },
    });
    return this.toItem(updated);
  }

  async currentTimer(auth: AuthContext): Promise<ActiveTimerItem | null> {
    await this.reapAbandoned(auth);
    const timer = await this.prisma.activeTimer.findUnique({
      where: { userId: auth.userId },
      include: { ticket: { select: { id: true, key: true, title: true } } },
    });
    if (!timer || timer.organizationId !== auth.organizationId) return null;
    return this.toTimer(timer);
  }

  async startTimer(
    auth: AuthContext,
    input: StartTimerInput,
    orgPermissions: Set<PermissionKey>,
  ): Promise<ActiveTimerItem> {
    if (!orgPermissions.has('worklogs.create')) throw AppException.forbidden();
    await this.reapAbandoned(auth);
    const existing = await this.prisma.activeTimer.findUnique({ where: { userId: auth.userId } });
    if (existing) throw AppException.conflict('Stop the running timer before starting another.');
    const access = await this.tickets.requireVisible(auth, input.ticketId, orgPermissions);
    const timer = await this.prisma.activeTimer.create({
      data: {
        organizationId: auth.organizationId,
        userId: auth.userId,
        ticketId: access.ticketId,
      },
      include: { ticket: { select: { id: true, key: true, title: true } } },
    });
    return this.toTimer(timer);
  }

  async stopTimer(auth: AuthContext, meta: RequestMeta): Promise<WorklogItem> {
    const timer = await this.prisma.activeTimer.findUnique({
      where: { userId: auth.userId },
      include: { ticket: { select: { id: true, key: true, title: true } } },
    });
    if (!timer || timer.organizationId !== auth.organizationId) {
      throw AppException.notFound('No running timer.');
    }
    const minutes = Math.max(1, Math.round((Date.now() - timer.startedAt.getTime()) / 60000));
    const worklog = await this.prisma.$transaction(async (tx) => {
      const created = await tx.worklog.create({
        data: {
          organizationId: auth.organizationId,
          ticketId: timer.ticketId,
          userId: auth.userId,
          startedAt: timer.startedAt,
          minutes,
          description: `Timer on ${timer.ticket.key}`,
          source: 'TIMER',
        },
        include: {
          user: { select: userRefSelect },
          ticket: { select: { id: true, key: true, title: true } },
        },
      });
      await tx.activeTimer.delete({ where: { id: timer.id } });
      await this.audit.record(
        {
          organizationId: auth.organizationId,
          actorUserId: auth.userId,
          action: 'timer.stopped',
          resourceType: 'worklog',
          resourceId: created.id,
          meta,
          metadata: { minutes },
        },
        tx,
      );
      return created;
    });
    return this.toItem(worklog);
  }

  async timesheet(
    auth: AuthContext,
    query: TimesheetQuery,
    orgPermissions: Set<PermissionKey>,
  ): Promise<TimesheetReport> {
    const userId = query.userId ?? auth.userId;
    if (userId !== auth.userId && !orgPermissions.has('worklogs.read_team')) {
      throw AppException.forbidden();
    }
    const from = new Date(`${query.from}T00:00:00.000Z`);
    const to = new Date(`${query.to}T23:59:59.999Z`);
    const rows = await this.prisma.worklog.findMany({
      where: {
        organizationId: auth.organizationId,
        userId,
        deletedAt: null,
        startedAt: { gte: from, lte: to },
      },
      include: {
        user: { select: userRefSelect },
        ticket: { select: { estimateMinutes: true } },
      },
    });
    const grouped = new Map<
      string,
      { user: WorklogItem['user']; date: string; minutes: number; estimateMinutes: number }
    >();
    for (const row of rows) {
      const date = row.startedAt.toISOString().slice(0, 10);
      const key = `${row.userId}:${date}`;
      const current = grouped.get(key) ?? {
        user: toUserRef(row.user),
        date,
        minutes: 0,
        estimateMinutes: 0,
      };
      current.minutes += row.minutes;
      current.estimateMinutes += row.ticket.estimateMinutes ?? 0;
      grouped.set(key, current);
    }
    const list = [...grouped.values()].sort((a, b) => a.date.localeCompare(b.date));
    return {
      from: query.from,
      to: query.to,
      totalMinutes: list.reduce((sum, row) => sum + row.minutes, 0),
      rows: list,
    };
  }

  timesheetCsv(report: TimesheetReport): string {
    const lines = ['date,user,minutes,estimateMinutes'];
    for (const row of report.rows) {
      lines.push(
        `${row.date},"${row.user.name.replaceAll('"', '""')}",${row.minutes},${row.estimateMinutes}`,
      );
    }
    return `${lines.join('\n')}\n`;
  }

  private async reapAbandoned(auth: AuthContext): Promise<void> {
    const timer = await this.prisma.activeTimer.findUnique({ where: { userId: auth.userId } });
    if (!timer || Date.now() - timer.startedAt.getTime() < ABANDONED_MS) return;
    const minutes = Math.min(
      12 * 60,
      Math.max(1, Math.round((Date.now() - timer.startedAt.getTime()) / 60000)),
    );
    await this.prisma.$transaction(async (tx) => {
      await tx.worklog.create({
        data: {
          organizationId: timer.organizationId,
          ticketId: timer.ticketId,
          userId: timer.userId,
          startedAt: timer.startedAt,
          minutes,
          description: 'Abandoned timer auto-stopped after 12 hours',
          source: 'TIMER',
        },
      });
      await tx.activeTimer.delete({ where: { id: timer.id } });
    });
  }

  private async requireOwn(auth: AuthContext, id: string) {
    const row = await this.prisma.worklog.findFirst({
      where: { id, organizationId: auth.organizationId, userId: auth.userId, deletedAt: null },
    });
    if (!row) throw AppException.notFound('Worklog not found.');
    return row;
  }

  private toItem(row: {
    id: string;
    startedAt: Date;
    minutes: number;
    description: string;
    source: WorklogItem['source'];
    approval: WorklogItem['approval'];
    createdAt: Date;
    user: { id: string; name: string; email: string; avatarUrl: string | null };
    ticket: { id: string; key: string; title: string };
  }): WorklogItem {
    return {
      id: row.id,
      ticket: row.ticket,
      user: toUserRef(row.user),
      startedAt: row.startedAt.toISOString(),
      minutes: row.minutes,
      description: row.description,
      source: row.source,
      approval: row.approval,
      createdAt: row.createdAt.toISOString(),
    };
  }

  private toTimer(timer: {
    id: string;
    startedAt: Date;
    ticket: { id: string; key: string; title: string };
  }): ActiveTimerItem {
    return {
      id: timer.id,
      ticket: timer.ticket,
      startedAt: timer.startedAt.toISOString(),
      elapsedMinutes: Math.max(0, Math.round((Date.now() - timer.startedAt.getTime()) / 60000)),
    };
  }
}
