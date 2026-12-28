import {
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
  forwardRef,
} from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { Queue, Worker } from 'bullmq';
import type { AutomationExecutionItem, AutomationRuleItem, PermissionKey } from '@hey/shared-types';
import type {
  CreateAutomationRuleInput,
  TestAutomationRuleInput,
  UpdateAutomationRuleInput,
} from '@hey/shared-validation';
import { AuditService } from '../audit/audit.service';
import type { AuthContext } from '../auth/auth-context';
import { AppException } from '../common/http/app-exception';
import type { RequestMeta } from '../common/http/request-context';
import { APP_CONFIG, type AppConfig } from '../config/config.module';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { TicketsService } from '../tickets/tickets.service';

const QUEUE = 'hey-automation';
const MAX_DEPTH = 3;

export interface AutomationJob {
  organizationId: string;
  trigger: string;
  triggerKey: string;
  projectId?: string;
  ticketId?: string;
  actorUserId: string;
  depth?: number;
  dryRun?: boolean;
  ruleId?: string;
}

@Injectable()
export class AutomationService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(AutomationService.name);
  private queue: Queue | null = null;
  private worker: Worker | null = null;
  private dueTimer: NodeJS.Timeout | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
    @Inject(forwardRef(() => TicketsService)) private readonly tickets: TicketsService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  async onModuleInit(): Promise<void> {
    // Serverless functions are short-lived: no worker or hourly timer; jobs run inline.
    if (this.config.NODE_ENV === 'test' || this.config.SERVERLESS) return;
    try {
      const Redis = (await import('ioredis')).default;
      const connection = new Redis(this.config.REDIS_URL, { maxRetriesPerRequest: null });
      this.queue = new Queue(QUEUE, { connection });
      this.worker = new Worker(QUEUE, async (job) => this.run(job.data as AutomationJob), {
        connection: connection.duplicate(),
      });
    } catch (error) {
      this.logger.warn(`Automation queue unavailable: ${(error as Error).message}`);
    }
    this.dueTimer = setInterval(
      () => {
        void this.scanDueTickets();
      },
      60 * 60 * 1000,
    );
    this.dueTimer.unref();
    void this.scanDueTickets();
  }

  async onModuleDestroy(): Promise<void> {
    if (this.dueTimer) clearInterval(this.dueTimer);
    await this.worker?.close();
    await this.queue?.close();
  }

  private async scanDueTickets(): Promise<void> {
    const start = new Date();
    start.setUTCHours(0, 0, 0, 0);
    const end = new Date(start);
    end.setUTCDate(end.getUTCDate() + 1);
    const tickets = await this.prisma.ticket.findMany({
      where: {
        deletedAt: null,
        dueDate: { gte: start, lt: end },
        status: { category: { not: 'DONE' } },
      },
      select: {
        id: true,
        organizationId: true,
        projectId: true,
        reporterId: true,
        assigneeId: true,
        key: true,
      },
      take: 200,
    });
    for (const ticket of tickets) {
      await this.enqueue({
        organizationId: ticket.organizationId,
        trigger: 'ticket.due',
        triggerKey: `ticket.due:${ticket.id}:${start.toISOString().slice(0, 10)}`,
        projectId: ticket.projectId,
        ticketId: ticket.id,
        actorUserId: ticket.assigneeId ?? ticket.reporterId,
      });
    }
  }

  async list(auth: AuthContext): Promise<AutomationRuleItem[]> {
    const rows = await this.prisma.automationRule.findMany({
      where: { organizationId: auth.organizationId },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((row) => this.toRule(row));
  }

  async create(
    auth: AuthContext,
    input: CreateAutomationRuleInput,
    orgPermissions: Set<PermissionKey>,
    meta: RequestMeta,
  ): Promise<AutomationRuleItem> {
    if (!orgPermissions.has('automation.manage')) throw AppException.forbidden();
    const row = await this.prisma.automationRule.create({
      data: {
        organizationId: auth.organizationId,
        projectId: input.projectId ?? null,
        name: input.name,
        description: input.description ?? null,
        trigger: input.trigger,
        conditions: input.conditions as Prisma.InputJsonValue,
        actions: input.actions as Prisma.InputJsonValue,
        enabled: input.enabled,
        createdById: auth.userId,
      },
    });
    await this.audit.record({
      organizationId: auth.organizationId,
      actorUserId: auth.userId,
      action: 'automation.created',
      resourceType: 'automation_rule',
      resourceId: row.id,
      meta,
    });
    return this.toRule(row);
  }

  async update(
    auth: AuthContext,
    id: string,
    input: UpdateAutomationRuleInput,
    orgPermissions: Set<PermissionKey>,
  ): Promise<AutomationRuleItem> {
    if (!orgPermissions.has('automation.manage')) throw AppException.forbidden();
    const existing = await this.prisma.automationRule.findFirst({
      where: { id, organizationId: auth.organizationId },
    });
    if (!existing) throw AppException.notFound('Rule not found.');
    const row = await this.prisma.automationRule.update({
      where: { id },
      data: {
        name: input.name,
        description: input.description,
        trigger: input.trigger,
        conditions: input.conditions as Prisma.InputJsonValue | undefined,
        actions: input.actions as Prisma.InputJsonValue | undefined,
        enabled: input.enabled,
        projectId: input.projectId,
      },
    });
    return this.toRule(row);
  }

  async executions(auth: AuthContext, ruleId?: string): Promise<AutomationExecutionItem[]> {
    const rows = await this.prisma.automationExecution.findMany({
      where: { organizationId: auth.organizationId, ...(ruleId ? { ruleId } : {}) },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    return rows.map((row) => ({
      id: row.id,
      ruleId: row.ruleId,
      triggerKey: row.triggerKey,
      status: row.status,
      dryRun: row.dryRun,
      detail: row.detail,
      createdAt: row.createdAt.toISOString(),
    }));
  }

  async test(
    auth: AuthContext,
    id: string,
    input: TestAutomationRuleInput,
    orgPermissions: Set<PermissionKey>,
  ): Promise<AutomationExecutionItem[]> {
    if (!orgPermissions.has('automation.manage')) throw AppException.forbidden();
    const rule = await this.prisma.automationRule.findFirst({
      where: { id, organizationId: auth.organizationId },
    });
    if (!rule) throw AppException.notFound('Rule not found.');
    await this.run({
      organizationId: auth.organizationId,
      trigger: rule.trigger,
      triggerKey: `test:${rule.id}:${Date.now()}`,
      projectId: rule.projectId ?? undefined,
      ticketId: input.ticketId,
      actorUserId: auth.userId,
      dryRun: input.dryRun,
      ruleId: rule.id,
    });
    return this.executions(auth, rule.id);
  }

  async enqueue(job: AutomationJob): Promise<void> {
    if ((job.depth ?? 0) >= MAX_DEPTH) return;
    if (this.queue) {
      await this.queue.add('run', job, {
        attempts: 3,
        backoff: { type: 'exponential', delay: 1500 },
        jobId: job.triggerKey.slice(0, 120),
      });
      return;
    }
    await this.run(job);
  }

  async run(job: AutomationJob): Promise<void> {
    const rules = await this.prisma.automationRule.findMany({
      where: {
        organizationId: job.organizationId,
        enabled: true,
        trigger: job.trigger,
        ...(job.ruleId ? { id: job.ruleId } : {}),
        OR: [{ projectId: null }, ...(job.projectId ? [{ projectId: job.projectId }] : [])],
      },
    });
    const ticket = job.ticketId
      ? await this.prisma.ticket.findFirst({
          where: { id: job.ticketId, organizationId: job.organizationId },
          include: { status: true },
        })
      : null;
    for (const rule of rules) {
      const existing = await this.prisma.automationExecution.findUnique({
        where: { ruleId_triggerKey: { ruleId: rule.id, triggerKey: job.triggerKey } },
      });
      if (existing && !job.dryRun) continue;
      if (!this.matches(rule.conditions, ticket)) {
        await this.record(job, rule.id, 'SKIPPED', { reason: 'conditions' });
        continue;
      }
      try {
        const detail = await this.executeActions(job, rule.actions, ticket);
        await this.record(job, rule.id, job.dryRun ? 'DRY_RUN' : 'SUCCEEDED', detail);
      } catch (error) {
        await this.record(job, rule.id, 'FAILED', { error: (error as Error).message });
        if (!job.dryRun) throw error;
      }
    }
  }

  private matches(
    conditions: unknown,
    ticket: { type: string; priority: string; status: { key: string } } | null,
  ) {
    const list = Array.isArray(conditions) ? conditions : [];
    for (const condition of list) {
      if (!condition || typeof condition !== 'object') continue;
      const item = condition as { field?: string; equals?: string };
      if (!ticket || !item.field) continue;
      const value =
        item.field === 'status'
          ? ticket.status.key
          : item.field === 'type'
            ? ticket.type
            : item.field === 'priority'
              ? ticket.priority
              : undefined;
      if (item.equals && value !== item.equals) return false;
    }
    return true;
  }

  private async executeActions(
    job: AutomationJob,
    actions: unknown,
    ticket: {
      id: string;
      key: string;
      assigneeId: string | null;
      reporterId: string;
      projectId: string;
    } | null,
  ) {
    const list = Array.isArray(actions) ? actions : [];
    const applied: unknown[] = [];
    for (const action of list) {
      if (!action || typeof action !== 'object') continue;
      const item = action as {
        type?: string;
        userId?: string;
        body?: string;
        toStatusId?: string;
        title?: string;
      };
      if (job.dryRun) {
        applied.push({ ...item, dryRun: true });
        continue;
      }
      if (item.type === 'notify') {
        const userIds = [item.userId, ticket?.assigneeId, ticket?.reporterId].filter(
          Boolean,
        ) as string[];
        await this.notifications.notify({
          organizationId: job.organizationId,
          userIds,
          eventType: 'automation',
          title: item.title ?? 'Automation',
          body: item.body ?? `Rule ran for ${ticket?.key ?? 'a record'}`,
          href: ticket ? `/projects` : undefined,
        });
      }
      if (item.type === 'comment' && ticket && item.body) {
        await this.prisma.ticketComment.create({
          data: {
            organizationId: job.organizationId,
            ticketId: ticket.id,
            authorId: job.actorUserId,
            body: item.body,
          },
        });
      }
      if (item.type === 'transition' && ticket && item.toStatusId) {
        const target = await this.prisma.workflowStatus.findUnique({
          where: { id: item.toStatusId },
        });
        if (target?.category === 'DONE' && job.trigger === 'github.pr_merged') {
          applied.push({
            type: 'transition',
            skipped: 'GitHub merge never auto-completes a ticket',
          });
          continue;
        }
        const permissions = new Set<PermissionKey>([
          'tickets.read',
          'tickets.transition',
          'tickets.update',
        ]);
        await this.tickets.transition(
          {
            userId: job.actorUserId,
            organizationId: job.organizationId,
            sessionId: 'automation',
            mustChangePassword: false,
          },
          ticket.id,
          { toStatusId: item.toStatusId },
          permissions,
          { requestId: 'automation', ipAddress: null, userAgent: 'automation' },
        );
      }
      applied.push(item);
    }
    return { applied };
  }

  private async record(job: AutomationJob, ruleId: string, status: string, detail: unknown) {
    await this.prisma.automationExecution.upsert({
      where: { ruleId_triggerKey: { ruleId, triggerKey: job.triggerKey } },
      update: { status, detail: detail as object, dryRun: Boolean(job.dryRun) },
      create: {
        organizationId: job.organizationId,
        ruleId,
        triggerKey: job.triggerKey,
        status,
        dryRun: Boolean(job.dryRun),
        detail: detail as object,
      },
    });
  }

  private toRule(row: {
    id: string;
    projectId: string | null;
    name: string;
    description: string | null;
    trigger: string;
    conditions: unknown;
    actions: unknown;
    enabled: boolean;
    createdAt: Date;
  }): AutomationRuleItem {
    return {
      id: row.id,
      projectId: row.projectId,
      name: row.name,
      description: row.description,
      trigger: row.trigger,
      conditions: row.conditions,
      actions: row.actions,
      enabled: row.enabled,
      createdAt: row.createdAt.toISOString(),
    };
  }
}
