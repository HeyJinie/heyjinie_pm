import { Inject, Logger, type OnModuleDestroy } from '@nestjs/common';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  OnGatewayInit,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { createAdapter } from '@socket.io/redis-adapter';
import Redis from 'ioredis';
import type { Server, Socket } from 'socket.io';
import { APP_CONFIG, type AppConfig } from '../config/config.module';
import { PrismaService } from '../prisma/prisma.service';
import { ProjectAccessService } from '../projects/project-access.service';
import { PermissionsService } from '../permissions/permissions.service';
import type { AuthContext } from '../auth/auth-context';
import { SessionService } from '../auth/session.service';
import { PresenceService } from './presence.service';
import { verifyRealtimeTicket } from './realtime-ticket';
import { RealtimeService } from './realtime.service';

@WebSocketGateway({
  // Same allow-list as the REST API. Read per request because this decorator
  // runs before configuration is loaded; handleConnection checks it again.
  cors: {
    origin: (
      origin: string | undefined,
      callback: (error: Error | null, allow?: boolean) => void,
    ) => callback(null, !origin || allowedOrigins().includes(origin)),
    credentials: true,
  },
  path: '/socket.io',
})
export class RealtimeGateway
  implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect, OnModuleDestroy
{
  private readonly logger = new Logger(RealtimeGateway.name);
  private pub: Redis | null = null;
  private sub: Redis | null = null;

  @WebSocketServer()
  server!: Server;

  constructor(
    private readonly sessions: SessionService,
    private readonly prisma: PrismaService,
    private readonly projects: ProjectAccessService,
    private readonly permissions: PermissionsService,
    private readonly realtime: RealtimeService,
    private readonly presence: PresenceService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  async afterInit(server: Server): Promise<void> {
    this.realtime.attach(server);
    if (this.config.NODE_ENV === 'test' || this.config.SERVERLESS) return;
    try {
      this.pub = new Redis(this.config.REDIS_URL, { maxRetriesPerRequest: null });
      this.sub = this.pub.duplicate();
      await Promise.all([waitUntilReady(this.pub), waitUntilReady(this.sub)]);
      server.adapter(createAdapter(this.pub, this.sub));
    } catch (error) {
      this.logger.warn(`Redis adapter unavailable: ${(error as Error).message}`);
    }
  }

  onModuleDestroy(): void {
    this.pub?.disconnect();
    this.sub?.disconnect();
  }

  async handleConnection(client: Socket): Promise<void> {
    // Browsers always send Origin; refuse other websites (cross-site WebSocket hijacking).
    const origin = client.handshake.headers.origin;
    if (origin && !this.config.CORS_ORIGINS.includes(origin)) {
      client.disconnect(true);
      return;
    }
    const auth = await this.authenticate(client);
    if (!auth || auth.mustChangePassword) {
      client.disconnect(true);
      return;
    }
    (client.data as { auth?: AuthContext }).auth = auth;
    await client.join(`user:${auth.userId}`);
    await client.join(`org:${auth.organizationId}`);
    this.presence.connect(auth.userId, client.id);
    this.realtime.emitToOrganization(auth.organizationId, 'presence', {
      userId: auth.userId,
      online: true,
      lastSeenAt: null,
    });
  }

  /**
   * A ticket from POST /realtime/ticket (web app and API on different
   * domains, e.g. Vercel + Render), or the session cookie when both are on
   * the same site (local development). Either way the session is checked live.
   */
  private async authenticate(client: Socket): Promise<AuthContext | null> {
    const ticket = (client.handshake.auth as { ticket?: unknown } | undefined)?.ticket;
    if (ticket !== undefined) {
      const sessionId = verifyRealtimeTicket(ticket, this.config.SESSION_SECRET);
      return sessionId ? this.sessions.validateById(sessionId) : null;
    }
    const token = readCookie(
      client.handshake.headers.cookie ?? '',
      this.config.SESSION_COOKIE_NAME,
    );
    return token ? this.sessions.validate(token) : null;
  }

  handleDisconnect(client: Socket): void {
    const auth = (client.data as { auth?: AuthContext }).auth;
    if (!auth) return;
    const at = new Date();
    this.presence.disconnect(auth.userId, client.id, at);
    if (!this.presence.isOnline(auth.userId)) {
      this.realtime.emitToOrganization(auth.organizationId, 'presence', {
        userId: auth.userId,
        online: false,
        lastSeenAt: at.toISOString(),
      });
    }
  }

  @SubscribeMessage('joinProject')
  async joinProject(
    @ConnectedSocket() client: Socket,
    @MessageBody() body: { projectId?: string },
  ): Promise<{ ok: boolean }> {
    const auth = (client.data as { auth?: AuthContext }).auth;
    if (!auth || !body?.projectId) return { ok: false };
    const orgPermissions = await this.permissions.forUser(auth);
    try {
      await this.projects.requireVisible(auth, body.projectId, orgPermissions);
      await client.join(`project:${body.projectId}`);
      return { ok: true };
    } catch {
      return { ok: false };
    }
  }

  @SubscribeMessage('joinChannel')
  async joinChannel(
    @ConnectedSocket() client: Socket,
    @MessageBody() body: { channelId?: string },
  ): Promise<{ ok: boolean }> {
    const auth = (client.data as { auth?: AuthContext }).auth;
    if (!auth || !body?.channelId) return { ok: false };
    const member = await this.prisma.chatChannelMember.findFirst({
      where: {
        organizationId: auth.organizationId,
        channelId: body.channelId,
        userId: auth.userId,
      },
    });
    if (!member) return { ok: false };
    await client.join(`channel:${body.channelId}`);
    return { ok: true };
  }
}

function waitUntilReady(client: Redis): Promise<void> {
  if (client.status === 'ready') return Promise.resolve();
  return new Promise((resolve, reject) => {
    client.once('ready', () => resolve());
    client.once('error', reject);
  });
}

function readCookie(header: string, name: string): string | null {
  for (const part of header.split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key === name) return decodeURIComponent(rest.join('='));
  }
  return null;
}

/** CORS_ORIGINS as parsed by config/env.ts (comma-separated, default localhost:3000). */
function allowedOrigins(): string[] {
  return (process.env.CORS_ORIGINS ?? 'http://localhost:3000')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
}
