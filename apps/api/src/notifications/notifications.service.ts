import {
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { Queue, Worker } from 'bullmq';
import type Redis from 'ioredis';
import type { NotificationItem, NotificationPreferenceItem } from '@hey/shared-types';
import type { UpdateNotificationPreferenceInput } from '@hey/shared-validation';
import type { AuthContext } from '../auth/auth-context';
import { APP_CONFIG, type AppConfig } from '../config/config.module';
import { MailService } from '../mail/mail.service';
import { PrismaService } from '../prisma/prisma.service';
import { RealtimeService } from '../realtime/realtime.service';

const QUEUE = 'hey-notifications';

@Injectable()
export class NotificationsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(NotificationsService.name);
  private queue: Queue | null = null;
  private worker: Worker | null = null;
  private connection: Redis | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly mail: MailService,
    private readonly realtime: RealtimeService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  async onModuleInit(): Promise<void> {
    if (this.config.NODE_ENV === 'test' || this.config.SERVERLESS) return;
    try {
      const Redis = (await import('ioredis')).default;
      this.connection = new Redis(this.config.REDIS_URL, { maxRetriesPerRequest: null });
      this.queue = new Queue(QUEUE, { connection: this.connection });
      this.worker = new Worker(
        QUEUE,
        async (job) => {
          await this.deliverEmail(job.data as { notificationId: string; userId: string });
        },
        { connection: this.connection.duplicate(), concurrency: 2 },
      );
      this.worker.on('failed', (job, error) => {
        this.logger.warn(`Notification job ${job?.id} failed: ${error.message}`);
      });
    } catch (error) {
      this.logger.warn(`Notification queue unavailable: ${(error as Error).message}`);
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.worker?.close();
    await this.queue?.close();
    this.connection?.disconnect();
  }

  async list(auth: AuthContext): Promise<NotificationItem[]> {
    const rows = await this.prisma.notification.findMany({
      where: { organizationId: auth.organizationId, userId: auth.userId },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    return rows.map((row) => this.toItem(row));
  }

  async unreadCount(auth: AuthContext): Promise<{ count: number }> {
    const count = await this.prisma.notification.count({
      where: { organizationId: auth.organizationId, userId: auth.userId, readAt: null },
    });
    return { count };
  }

  async markRead(auth: AuthContext, id: string): Promise<NotificationItem> {
    const row = await this.prisma.notification.findFirst({
      where: { id, organizationId: auth.organizationId, userId: auth.userId },
    });
    if (!row) {
      const { AppException } = await import('../common/http/app-exception');
      throw AppException.notFound('Notification not found.');
    }
    const updated = await this.prisma.notification.update({
      where: { id },
      data: { readAt: row.readAt ?? new Date() },
    });
    return this.toItem(updated);
  }

  async markAllRead(auth: AuthContext): Promise<{ count: number }> {
    const result = await this.prisma.notification.updateMany({
      where: { organizationId: auth.organizationId, userId: auth.userId, readAt: null },
      data: { readAt: new Date() },
    });
    return { count: result.count };
  }

  async preferences(auth: AuthContext): Promise<NotificationPreferenceItem[]> {
    const rows = await this.prisma.userNotificationPreference.findMany({
      where: { organizationId: auth.organizationId, userId: auth.userId },
    });
    return rows.map((row) => ({
      eventType: row.eventType,
      channel: row.channel,
      enabled: row.enabled,
    }));
  }

  async setPreference(
    auth: AuthContext,
    input: UpdateNotificationPreferenceInput,
  ): Promise<NotificationPreferenceItem> {
    const row = await this.prisma.userNotificationPreference.upsert({
      where: {
        userId_eventType_channel: {
          userId: auth.userId,
          eventType: input.eventType,
          channel: input.channel,
        },
      },
      update: { enabled: input.enabled },
      create: {
        organizationId: auth.organizationId,
        userId: auth.userId,
        eventType: input.eventType,
        channel: input.channel,
        enabled: input.enabled,
      },
    });
    return { eventType: row.eventType, channel: row.channel, enabled: row.enabled };
  }

  async notify(params: {
    organizationId: string;
    userIds: string[];
    actorUserId?: string;
    eventType: string;
    title: string;
    body: string;
    href?: string;
  }): Promise<void> {
    const unique = [...new Set(params.userIds)].filter((id) => id && id !== params.actorUserId);
    for (const userId of unique) {
      const inApp = await this.enabled(userId, params.eventType, 'IN_APP');
      const email = await this.enabled(userId, params.eventType, 'EMAIL');
      if (!inApp && !email) continue;
      const notification = await this.prisma.notification.create({
        data: {
          organizationId: params.organizationId,
          userId,
          eventType: params.eventType,
          title: params.title,
          body: params.body,
          href: params.href ?? null,
        },
      });
      if (inApp) {
        await this.prisma.notificationDelivery.create({
          data: {
            organizationId: params.organizationId,
            notificationId: notification.id,
            channel: 'IN_APP',
            status: 'DELIVERED',
          },
        });
        this.realtime.emitToUser(userId, 'notification', this.toItem(notification));
      }
      if (email) {
        await this.prisma.notificationDelivery.create({
          data: {
            organizationId: params.organizationId,
            notificationId: notification.id,
            channel: 'EMAIL',
            status: 'QUEUED',
          },
        });
        if (this.queue) {
          await this.queue.add(
            'email',
            { notificationId: notification.id, userId },
            { attempts: 3, backoff: { type: 'exponential', delay: 2000 } },
          );
        } else {
          await this.deliverEmail({ notificationId: notification.id, userId });
        }
      }
    }
  }

  private async enabled(
    userId: string,
    eventType: string,
    channel: 'IN_APP' | 'EMAIL',
  ): Promise<boolean> {
    const pref = await this.prisma.userNotificationPreference.findUnique({
      where: { userId_eventType_channel: { userId, eventType, channel } },
    });
    if (pref) return pref.enabled;
    return channel === 'IN_APP';
  }

  private async deliverEmail(data: { notificationId: string; userId: string }): Promise<void> {
    const notification = await this.prisma.notification.findUnique({
      where: { id: data.notificationId },
    });
    const user = await this.prisma.user.findUnique({ where: { id: data.userId } });
    if (!notification || !user) return;
    try {
      await this.mail.send({
        to: user.email,
        subject: notification.title,
        text: `${notification.body}\n\n${notification.href ? `${this.config.WEB_APP_URL}${notification.href}` : ''}`,
        html: `<p>${escapeHtml(notification.body)}</p>`,
      });
      await this.prisma.notificationDelivery.updateMany({
        where: { notificationId: notification.id, channel: 'EMAIL' },
        data: { status: 'DELIVERED', error: null },
      });
    } catch (error) {
      await this.prisma.notificationDelivery.updateMany({
        where: { notificationId: notification.id, channel: 'EMAIL' },
        data: { status: 'FAILED', error: (error as Error).message.slice(0, 500) },
      });
      throw error;
    }
  }

  private toItem(row: {
    id: string;
    eventType: string;
    title: string;
    body: string;
    href: string | null;
    readAt: Date | null;
    createdAt: Date;
  }): NotificationItem {
    return {
      id: row.id,
      eventType: row.eventType,
      title: row.title,
      body: row.body,
      href: row.href,
      readAt: row.readAt?.toISOString() ?? null,
      createdAt: row.createdAt.toISOString(),
    };
  }
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}
