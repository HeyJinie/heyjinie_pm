import { Injectable } from '@nestjs/common';
import type { ChatChannelItem, ChatMessageItem, PermissionKey } from '@hey/shared-types';
import type {
  CreateChatChannelInput,
  CreateChatMessageInput,
  UpdateChatMessageInput,
} from '@hey/shared-validation';
import type { AuthContext } from '../auth/auth-context';
import { AppException } from '../common/http/app-exception';
import { PrismaService } from '../prisma/prisma.service';
import { ProjectAccessService } from '../projects/project-access.service';
import { RealtimeService } from '../realtime/realtime.service';
import {
  ALLOWED_EXTENSIONS,
  ALLOWED_MIMES,
  extensionOf,
  matchesSignature,
} from '../storage/file-signature';
import { StorageService } from '../storage/storage.service';
import { toUserRef, userRefSelect } from '../users/users.mapper';

@Injectable()
export class ChatService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly projects: ProjectAccessService,
    private readonly realtime: RealtimeService,
    private readonly storage: StorageService,
  ) {}

  async listChannels(
    auth: AuthContext,
    orgPermissions: Set<PermissionKey>,
  ): Promise<ChatChannelItem[]> {
    await this.ensureDefaults(auth, orgPermissions);
    const memberships = await this.prisma.chatChannelMember.findMany({
      where: { organizationId: auth.organizationId, userId: auth.userId },
      include: {
        channel: {
          include: {
            messages: { orderBy: { createdAt: 'desc' }, take: 1, select: { createdAt: true } },
          },
        },
      },
    });
    const items: ChatChannelItem[] = [];
    for (const membership of memberships) {
      const unread = await this.prisma.chatMessage.count({
        where: {
          channelId: membership.channelId,
          deletedAt: null,
          createdAt: membership.lastReadAt ? { gt: membership.lastReadAt } : undefined,
          authorId: { not: auth.userId },
        },
      });
      items.push({
        id: membership.channel.id,
        type: membership.channel.type,
        name: membership.channel.name,
        projectId: membership.channel.projectId,
        teamId: membership.channel.teamId,
        unreadCount: unread,
        lastMessageAt: membership.channel.messages[0]?.createdAt.toISOString() ?? null,
      });
    }
    return items.sort((a, b) => (b.lastMessageAt ?? '').localeCompare(a.lastMessageAt ?? ''));
  }

  async createChannel(
    auth: AuthContext,
    input: CreateChatChannelInput,
    orgPermissions: Set<PermissionKey>,
  ): Promise<ChatChannelItem> {
    if (
      ['PROJECT_PUBLIC', 'PROJECT_PRIVATE', 'TEAM', 'ANNOUNCEMENT'].includes(input.type) &&
      !orgPermissions.has('chat.manage_channels')
    ) {
      throw AppException.forbidden();
    }
    if (input.projectId) {
      await this.projects.requireVisible(auth, input.projectId, orgPermissions);
    }
    const memberIds = new Set([auth.userId, ...(input.memberIds ?? [])]);
    if (input.type === 'TEAM' && input.teamId) {
      const members = await this.prisma.teamMember.findMany({
        where: { teamId: input.teamId },
        select: { userId: true },
      });
      for (const member of members) memberIds.add(member.userId);
    }
    const channel = await this.prisma.chatChannel.create({
      data: {
        organizationId: auth.organizationId,
        type: input.type,
        name: input.name,
        projectId: input.projectId ?? null,
        teamId: input.teamId ?? null,
        createdById: auth.userId,
        members: {
          create: [...memberIds].map((userId) => ({
            organizationId: auth.organizationId,
            userId,
          })),
        },
      },
    });
    return {
      id: channel.id,
      type: channel.type,
      name: channel.name,
      projectId: channel.projectId,
      teamId: channel.teamId,
      unreadCount: 0,
      lastMessageAt: null,
    };
  }

  async listMessages(auth: AuthContext, channelId: string): Promise<ChatMessageItem[]> {
    await this.requireMember(auth, channelId);
    const rows = await this.prisma.chatMessage.findMany({
      where: { organizationId: auth.organizationId, channelId },
      include: {
        author: { select: userRefSelect },
        pins: { select: { id: true } },
        attachments: { include: { file: true } },
      },
      orderBy: { createdAt: 'asc' },
      take: 200,
    });
    await this.prisma.chatChannelMember.updateMany({
      where: { channelId, userId: auth.userId },
      data: { lastReadAt: new Date() },
    });
    return rows.map((row) => this.toMessage(row));
  }

  async postMessage(
    auth: AuthContext,
    channelId: string,
    input: CreateChatMessageInput,
  ): Promise<ChatMessageItem> {
    await this.requireMember(auth, channelId);
    if (input.parentId) {
      const parent = await this.prisma.chatMessage.findFirst({
        where: { id: input.parentId, channelId },
      });
      if (!parent)
        throw AppException.validation([
          { path: 'parentId', message: 'Choose a message in this channel' },
        ]);
    }
    const created = await this.prisma.chatMessage.create({
      data: {
        organizationId: auth.organizationId,
        channelId,
        authorId: auth.userId,
        parentId: input.parentId ?? null,
        body: input.body,
        ticketKey: input.ticketKey ?? extractTicketKey(input.body),
      },
      include: {
        author: { select: userRefSelect },
        pins: { select: { id: true } },
        attachments: { include: { file: true } },
      },
    });
    const item = this.toMessage(created);
    this.realtime.emitToChannel(channelId, 'chat.message', item);
    return item;
  }

  async editMessage(
    auth: AuthContext,
    messageId: string,
    input: UpdateChatMessageInput,
  ): Promise<ChatMessageItem> {
    const message = await this.requireOwnMessage(auth, messageId);
    const updated = await this.prisma.chatMessage.update({
      where: { id: message.id },
      data: { body: input.body, editedAt: new Date() },
      include: {
        author: { select: userRefSelect },
        pins: { select: { id: true } },
        attachments: { include: { file: true } },
      },
    });
    return this.toMessage(updated);
  }

  async deleteMessage(auth: AuthContext, messageId: string): Promise<void> {
    const message = await this.requireOwnMessage(auth, messageId);
    await this.prisma.chatMessage.update({
      where: { id: message.id },
      data: { deletedAt: new Date(), body: '' },
    });
  }

  async pin(auth: AuthContext, channelId: string, messageId: string): Promise<void> {
    await this.requireMember(auth, channelId);
    await this.prisma.chatPin.upsert({
      where: { channelId_messageId: { channelId, messageId } },
      update: {},
      create: {
        organizationId: auth.organizationId,
        channelId,
        messageId,
        pinnedById: auth.userId,
      },
    });
  }

  async search(auth: AuthContext, q: string): Promise<ChatMessageItem[]> {
    const memberships = await this.prisma.chatChannelMember.findMany({
      where: { organizationId: auth.organizationId, userId: auth.userId },
      select: { channelId: true },
    });
    const rows = await this.prisma.chatMessage.findMany({
      where: {
        organizationId: auth.organizationId,
        channelId: { in: memberships.map((item) => item.channelId) },
        deletedAt: null,
        body: { contains: q, mode: 'insensitive' },
      },
      include: {
        author: { select: userRefSelect },
        pins: { select: { id: true } },
        attachments: { include: { file: true } },
      },
      take: 50,
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((row) => this.toMessage(row));
  }

  async attach(
    auth: AuthContext,
    messageId: string,
    file: Express.Multer.File | undefined,
  ): Promise<ChatMessageItem> {
    const message = await this.requireOwnMessage(auth, messageId);
    if (!file) throw AppException.validation([{ path: 'file', message: 'Choose a file' }]);
    const ext = extensionOf(file.originalname);
    if (
      !ALLOWED_EXTENSIONS.has(ext) ||
      !ALLOWED_MIMES.has(file.mimetype) ||
      !matchesSignature(file.mimetype, file.buffer)
    ) {
      throw AppException.validation([{ path: 'file', message: 'That file type is not allowed' }]);
    }
    const storageKey = await this.storage.put(auth.organizationId, file.buffer, file.mimetype);
    const asset = await this.prisma.fileAsset.create({
      data: {
        organizationId: auth.organizationId,
        uploadedById: auth.userId,
        storageKey,
        originalName: file.originalname.slice(0, 255),
        mimeType: file.mimetype,
        sizeBytes: file.size,
      },
    });
    await this.prisma.chatMessageAttachment.create({
      data: { organizationId: auth.organizationId, messageId: message.id, fileId: asset.id },
    });
    const updated = await this.prisma.chatMessage.findUniqueOrThrow({
      where: { id: message.id },
      include: {
        author: { select: userRefSelect },
        pins: { select: { id: true } },
        attachments: { include: { file: true } },
      },
    });
    return this.toMessage(updated);
  }

  private async ensureDefaults(auth: AuthContext, orgPermissions: Set<PermissionKey>) {
    const projects = await this.prisma.project.findMany({
      where: await this.projects.visibleProjectsWhere(auth, orgPermissions),
      select: { id: true, key: true, name: true },
    });
    for (const project of projects) {
      const existing = await this.prisma.chatChannel.findFirst({
        where: {
          organizationId: auth.organizationId,
          projectId: project.id,
          type: 'PROJECT_PUBLIC',
        },
      });
      const channel =
        existing ??
        (await this.prisma.chatChannel.create({
          data: {
            organizationId: auth.organizationId,
            type: 'PROJECT_PUBLIC',
            name: `${project.key} · ${project.name}`,
            projectId: project.id,
            createdById: auth.userId,
          },
        }));
      await this.prisma.chatChannelMember.upsert({
        where: { channelId_userId: { channelId: channel.id, userId: auth.userId } },
        update: {},
        create: {
          organizationId: auth.organizationId,
          channelId: channel.id,
          userId: auth.userId,
        },
      });
    }
  }

  private async requireMember(auth: AuthContext, channelId: string) {
    const member = await this.prisma.chatChannelMember.findFirst({
      where: { organizationId: auth.organizationId, channelId, userId: auth.userId },
    });
    if (!member) throw AppException.notFound('Channel not found.');
    return member;
  }

  private async requireOwnMessage(auth: AuthContext, messageId: string) {
    const message = await this.prisma.chatMessage.findFirst({
      where: { id: messageId, organizationId: auth.organizationId, deletedAt: null },
    });
    if (!message) throw AppException.notFound('Message not found.');
    await this.requireMember(auth, message.channelId);
    if (message.authorId !== auth.userId) throw AppException.forbidden();
    return message;
  }

  private toMessage(row: {
    id: string;
    channelId: string;
    parentId: string | null;
    body: string;
    ticketKey: string | null;
    editedAt: Date | null;
    deletedAt: Date | null;
    createdAt: Date;
    author: { id: string; name: string; email: string; avatarUrl: string | null };
    pins: { id: string }[];
    attachments: {
      file: { id: string; originalName: string; mimeType: string; sizeBytes: number };
    }[];
  }): ChatMessageItem {
    return {
      id: row.id,
      channelId: row.channelId,
      author: toUserRef(row.author),
      parentId: row.parentId,
      body: row.deletedAt ? '' : row.body,
      ticketKey: row.ticketKey,
      editedAt: row.editedAt?.toISOString() ?? null,
      deletedAt: row.deletedAt?.toISOString() ?? null,
      createdAt: row.createdAt.toISOString(),
      pinned: row.pins.length > 0,
      attachments: row.attachments.map((item) => ({
        id: item.file.id,
        originalName: item.file.originalName,
        mimeType: item.file.mimeType,
        sizeBytes: item.file.sizeBytes,
      })),
    };
  }
}

function extractTicketKey(body: string): string | null {
  const match = /\b([A-Z][A-Z0-9]{1,9}-\d+)\b/.exec(body);
  return match?.[1] ?? null;
}
