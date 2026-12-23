import { Inject, Injectable, forwardRef } from '@nestjs/common';
import { AutomationService } from '../automation/automation.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { RealtimeService } from '../realtime/realtime.service';

@Injectable()
export class TicketEventsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly realtime: RealtimeService,
    @Inject(forwardRef(() => AutomationService))
    private readonly automation: AutomationService,
  ) {}

  async ticketChanged(params: {
    organizationId: string;
    actorUserId: string;
    ticketId: string;
    projectId: string;
    projectKey: string;
    ticketKey: string;
    eventType: string;
    title: string;
    body: string;
    notifyUserIds: string[];
  }): Promise<void> {
    this.realtime.emitToProject(params.projectId, 'ticket.updated', {
      ticketId: params.ticketId,
      ticketKey: params.ticketKey,
      projectId: params.projectId,
    });
    this.realtime.emitToProject(params.projectId, 'board.updated', { projectId: params.projectId });
    await this.notifications.notify({
      organizationId: params.organizationId,
      userIds: params.notifyUserIds,
      actorUserId: params.actorUserId,
      eventType: params.eventType,
      title: params.title,
      body: params.body,
      href: `/projects/${params.projectKey}/issues/${params.ticketKey}`,
    });
    await this.automation.enqueue({
      organizationId: params.organizationId,
      trigger: params.eventType,
      triggerKey: `${params.eventType}:${params.ticketId}:${Date.now()}`,
      projectId: params.projectId,
      ticketId: params.ticketId,
      actorUserId: params.actorUserId,
    });
  }

  async watchersAndAssignee(ticketId: string): Promise<string[]> {
    const ticket = await this.prisma.ticket.findUnique({
      where: { id: ticketId },
      select: { assigneeId: true, reporterId: true, watchers: { select: { userId: true } } },
    });
    if (!ticket) return [];
    return [
      ticket.assigneeId,
      ticket.reporterId,
      ...ticket.watchers.map((item) => item.userId),
    ].filter((id): id is string => Boolean(id));
  }
}
