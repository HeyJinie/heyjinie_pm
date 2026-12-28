import { createHmac, timingSafeEqual } from 'node:crypto';
import {
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { Queue, Worker } from 'bullmq';
import type {
  GithubInstallationItem,
  IntegrationHealth,
  PermissionKey,
  TicketGithubLinkItem,
} from '@hey/shared-types';
import type {
  LinkTicketGithubInput,
  LocalGithubInstallInput,
  MapProjectRepositoryInput,
} from '@hey/shared-validation';
import type { AuthContext } from '../auth/auth-context';
import { AppException } from '../common/http/app-exception';
import { APP_CONFIG, type AppConfig } from '../config/config.module';
import { PrismaService } from '../prisma/prisma.service';
import { ProjectAccessService } from '../projects/project-access.service';
import { TicketAccessService } from '../tickets/ticket-access.service';
import { AutomationService } from '../automation/automation.service';

const QUEUE = 'hey-github';
const TICKET_KEY = /\b([A-Z][A-Z0-9]{1,9}-\d+)\b/g;

@Injectable()
export class GithubService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(GithubService.name);
  private queue: Queue | null = null;
  private worker: Worker | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly projects: ProjectAccessService,
    private readonly tickets: TicketAccessService,
    private readonly automation: AutomationService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  get configured(): boolean {
    return Boolean(this.config.GITHUB_APP_ID && this.config.GITHUB_WEBHOOK_SECRET);
  }

  async onModuleInit(): Promise<void> {
    if (this.config.NODE_ENV === 'test' || this.config.SERVERLESS) return;
    try {
      const Redis = (await import('ioredis')).default;
      const connection = new Redis(this.config.REDIS_URL, { maxRetriesPerRequest: null });
      this.queue = new Queue(QUEUE, { connection });
      this.worker = new Worker(
        QUEUE,
        async (job) => this.processEvent(job.data as { eventId: string }),
        { connection: connection.duplicate() },
      );
    } catch (error) {
      this.logger.warn(`GitHub queue unavailable: ${(error as Error).message}`);
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.worker?.close();
    await this.queue?.close();
  }

  installUrl(): { url: string | null; configured: boolean } {
    if (!this.config.GITHUB_APP_SLUG) return { url: null, configured: this.configured };
    return {
      url: `https://github.com/apps/${this.config.GITHUB_APP_SLUG}/installations/new`,
      configured: this.configured,
    };
  }

  async list(auth: AuthContext): Promise<GithubInstallationItem[]> {
    const rows = await this.prisma.githubInstallation.findMany({
      where: { organizationId: auth.organizationId },
      include: { repositories: { include: { projects: true } } },
    });
    return rows.map((row) => ({
      id: row.id,
      installationId: row.installationId,
      accountLogin: row.accountLogin,
      lastSyncAt: row.lastSyncAt?.toISOString() ?? null,
      lastError: row.lastError,
      configured: this.configured,
      repositories: row.repositories.map((repo) => ({
        id: repo.id,
        fullName: repo.fullName,
        defaultBranch: repo.defaultBranch,
        projectIds: repo.projects.map((item) => item.projectId),
      })),
    }));
  }

  async health(auth: AuthContext): Promise<IntegrationHealth> {
    const rows = await this.prisma.githubInstallation.findMany({
      where: { organizationId: auth.organizationId },
      orderBy: { lastSyncAt: 'desc' },
    });
    return {
      configured: this.configured,
      installations: rows.length,
      lastSyncAt: rows[0]?.lastSyncAt?.toISOString() ?? null,
      lastError: rows.find((row) => row.lastError)?.lastError ?? null,
    };
  }

  async localInstall(
    auth: AuthContext,
    input: LocalGithubInstallInput,
    orgPermissions: Set<PermissionKey>,
  ): Promise<GithubInstallationItem> {
    if (!orgPermissions.has('integrations.manage')) throw AppException.forbidden();
    // Manual registration is a local-testing shortcut. Production installs must
    // come from the GitHub App flow, whether or not App credentials are set.
    if (this.config.NODE_ENV === 'production') {
      throw AppException.forbidden('Use the GitHub App install flow in production.');
    }
    // installationId is globally unique: never let one organization take over
    // or modify another organization's installation (ADR 003).
    const existing = await this.prisma.githubInstallation.findUnique({
      where: { installationId: input.installationId },
      select: { organizationId: true },
    });
    if (existing && existing.organizationId !== auth.organizationId) {
      throw AppException.conflict('This GitHub installation is already linked elsewhere.', [
        { path: 'installationId', message: 'Already linked' },
      ]);
    }
    const installation = await this.prisma.githubInstallation.upsert({
      where: { installationId: input.installationId },
      update: { accountLogin: input.accountLogin, lastError: null },
      create: {
        organizationId: auth.organizationId,
        installationId: input.installationId,
        accountLogin: input.accountLogin,
      },
    });
    for (const repo of input.repositories) {
      await this.prisma.githubRepository.upsert({
        where: {
          installationId_githubRepoId: {
            installationId: installation.id,
            githubRepoId: repo.githubRepoId,
          },
        },
        update: { fullName: repo.fullName, defaultBranch: repo.defaultBranch ?? null },
        create: {
          organizationId: auth.organizationId,
          installationId: installation.id,
          githubRepoId: repo.githubRepoId,
          fullName: repo.fullName,
          defaultBranch: repo.defaultBranch ?? null,
        },
      });
    }
    const listed = await this.list(auth);
    return listed.find((item) => item.id === installation.id)!;
  }

  async mapRepository(
    auth: AuthContext,
    input: MapProjectRepositoryInput,
    orgPermissions: Set<PermissionKey>,
  ): Promise<void> {
    if (!orgPermissions.has('integrations.manage')) throw AppException.forbidden();
    await this.projects.requireVisible(auth, input.projectId, orgPermissions);
    const repo = await this.prisma.githubRepository.findFirst({
      where: { id: input.repositoryId, organizationId: auth.organizationId },
    });
    if (!repo) throw AppException.notFound('Repository not found.');
    await this.prisma.projectRepository.upsert({
      where: { projectId_repositoryId: { projectId: input.projectId, repositoryId: repo.id } },
      update: {},
      create: {
        organizationId: auth.organizationId,
        projectId: input.projectId,
        repositoryId: repo.id,
      },
    });
  }

  verifySignature(rawBody: Buffer, signature: string | undefined): boolean {
    const secret = this.config.GITHUB_WEBHOOK_SECRET;
    if (!secret || !signature?.startsWith('sha256=')) return false;
    const digest = createHmac('sha256', secret).update(rawBody).digest('hex');
    const expected = Buffer.from(`sha256=${digest}`);
    const actual = Buffer.from(signature);
    return expected.length === actual.length && timingSafeEqual(expected, actual);
  }

  async acceptWebhook(params: {
    deliveryId: string;
    eventName: string;
    payload: unknown;
    organizationId?: string;
  }): Promise<{ duplicate: boolean }> {
    const existing = await this.prisma.githubEvent.findUnique({
      where: { deliveryId: params.deliveryId },
    });
    if (existing) return { duplicate: true };
    const org =
      params.organizationId ??
      (
        await this.prisma.githubInstallation.findFirst({
          orderBy: { createdAt: 'asc' },
        })
      )?.organizationId;
    if (!org) throw AppException.notFound('No GitHub installation is registered.');
    const event = await this.prisma.githubEvent.create({
      data: {
        organizationId: org,
        deliveryId: params.deliveryId,
        eventName: params.eventName,
        payload: params.payload as object,
        status: 'QUEUED',
      },
    });
    if (this.queue) await this.queue.add('event', { eventId: event.id }, { attempts: 5 });
    else await this.processEvent({ eventId: event.id });
    return { duplicate: false };
  }

  async ticketLinks(
    auth: AuthContext,
    ticketIdOrKey: string,
    orgPermissions: Set<PermissionKey>,
  ): Promise<TicketGithubLinkItem[]> {
    const access = await this.tickets.requireVisible(auth, ticketIdOrKey, orgPermissions);
    const rows = await this.prisma.ticketGithubLink.findMany({
      where: { ticketId: access.ticketId },
      orderBy: { title: 'asc' },
    });
    return rows.map((row) => ({
      id: row.id,
      kind: row.kind,
      externalId: row.externalId,
      title: row.title,
      url: row.url,
      state: row.state,
    }));
  }

  async linkTicket(
    auth: AuthContext,
    ticketIdOrKey: string,
    input: LinkTicketGithubInput,
    orgPermissions: Set<PermissionKey>,
  ): Promise<TicketGithubLinkItem> {
    const access = await this.tickets.requireVisible(auth, ticketIdOrKey, orgPermissions);
    this.projects.requirePermission(access, 'tickets.update');
    const row = await this.prisma.ticketGithubLink.upsert({
      where: {
        ticketId_kind_externalId: {
          ticketId: access.ticketId,
          kind: input.kind,
          externalId: input.externalId,
        },
      },
      update: { title: input.title, url: input.url ?? null, state: input.state ?? null },
      create: {
        organizationId: auth.organizationId,
        ticketId: access.ticketId,
        kind: input.kind,
        externalId: input.externalId,
        title: input.title,
        url: input.url ?? null,
        state: input.state ?? null,
      },
    });
    return {
      id: row.id,
      kind: row.kind,
      externalId: row.externalId,
      title: row.title,
      url: row.url,
      state: row.state,
    };
  }

  private async processEvent(data: { eventId: string }): Promise<void> {
    const event = await this.prisma.githubEvent.findUnique({ where: { id: data.eventId } });
    if (!event || event.status === 'PROCESSED') return;
    try {
      const payload = event.payload as Record<string, unknown>;
      if (event.eventName === 'push') await this.handlePush(event.organizationId, payload);
      if (event.eventName === 'pull_request') await this.handlePull(event.organizationId, payload);
      await this.prisma.githubEvent.update({
        where: { id: event.id },
        data: { status: 'PROCESSED', error: null },
      });
      await this.prisma.githubInstallation.updateMany({
        where: { organizationId: event.organizationId },
        data: { lastSyncAt: new Date(), lastError: null },
      });
    } catch (error) {
      await this.prisma.githubEvent.update({
        where: { id: event.id },
        data: { status: 'FAILED', error: (error as Error).message.slice(0, 500) },
      });
      throw error;
    }
  }

  private async handlePush(organizationId: string, payload: Record<string, unknown>) {
    const repoName = (payload.repository as { full_name?: string } | undefined)?.full_name;
    const repo = repoName
      ? await this.prisma.githubRepository.findFirst({
          where: { organizationId, fullName: repoName },
        })
      : null;
    const ref = typeof payload.ref === 'string' ? payload.ref.replace(/^refs\/heads\//, '') : '';
    if (ref) {
      await this.linkKeys(organizationId, ref, 'branch', ref, ref, null, null);
    }
    const commits =
      (payload.commits as {
        id: string;
        message: string;
        timestamp: string;
        author?: { name?: string };
      }[]) ?? [];
    for (const commit of commits) {
      if (repo) {
        await this.prisma.githubCommit.upsert({
          where: { repositoryId_sha: { repositoryId: repo.id, sha: commit.id } },
          update: { message: commit.message.slice(0, 2000) },
          create: {
            organizationId,
            repositoryId: repo.id,
            sha: commit.id,
            message: commit.message.slice(0, 2000),
            authorName: commit.author?.name ?? null,
            committedAt: new Date(commit.timestamp),
          },
        });
      }
      await this.linkKeys(
        organizationId,
        commit.message,
        'commit',
        commit.id,
        commit.message,
        null,
        null,
      );
    }
  }

  private async handlePull(organizationId: string, payload: Record<string, unknown>) {
    const pr = payload.pull_request as
      | {
          number: number;
          title: string;
          state: string;
          merged?: boolean;
          html_url?: string;
          body?: string;
        }
      | undefined;
    if (!pr) return;
    const repoName = (payload.repository as { full_name?: string } | undefined)?.full_name;
    const repo = repoName
      ? await this.prisma.githubRepository.findFirst({
          where: { organizationId, fullName: repoName },
        })
      : null;
    if (repo) {
      await this.prisma.githubPullRequest.upsert({
        where: { repositoryId_number: { repositoryId: repo.id, number: pr.number } },
        update: {
          title: pr.title,
          state: pr.state,
          merged: Boolean(pr.merged),
          htmlUrl: pr.html_url ?? null,
        },
        create: {
          organizationId,
          repositoryId: repo.id,
          number: pr.number,
          title: pr.title,
          state: pr.state,
          merged: Boolean(pr.merged),
          htmlUrl: pr.html_url ?? null,
        },
      });
    }
    const text = `${pr.title} ${pr.body ?? ''}`;
    await this.linkKeys(
      organizationId,
      text,
      'pull_request',
      String(pr.number),
      pr.title,
      pr.html_url ?? null,
      pr.merged ? 'merged' : pr.state,
    );
    if (pr.merged) {
      const keys = [...text.matchAll(TICKET_KEY)].map((match) => match[1]!);
      for (const key of keys) {
        const ticket = await this.prisma.ticket.findFirst({
          where: { organizationId, key, deletedAt: null },
        });
        if (ticket) {
          await this.automation.enqueue({
            organizationId,
            trigger: 'github.pr_merged',
            triggerKey: `pr:${repo?.id ?? 'x'}:${pr.number}:${ticket.id}`,
            projectId: ticket.projectId,
            ticketId: ticket.id,
            actorUserId: ticket.reporterId,
          });
        }
      }
    }
  }

  private async linkKeys(
    organizationId: string,
    text: string,
    kind: string,
    externalId: string,
    title: string,
    url: string | null,
    state: string | null,
  ) {
    const keys = [...text.matchAll(TICKET_KEY)].map((match) => match[1]!);
    for (const key of keys) {
      const ticket = await this.prisma.ticket.findFirst({
        where: { organizationId, key, deletedAt: null },
      });
      if (!ticket) continue;
      await this.prisma.ticketGithubLink.upsert({
        where: { ticketId_kind_externalId: { ticketId: ticket.id, kind, externalId } },
        update: { title: title.slice(0, 300), url, state },
        create: {
          organizationId,
          ticketId: ticket.id,
          kind,
          externalId,
          title: title.slice(0, 300),
          url,
          state,
        },
      });
    }
  }
}
