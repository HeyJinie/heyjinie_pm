import { Inject, Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type { SessionSummary } from '@hey/shared-types';
import type { RequestMeta } from '../common/http/request-context';
import { APP_CONFIG, type AppConfig } from '../config/config.module';
import { PrismaService } from '../prisma/prisma.service';
import type { AuthContext } from './auth-context';
import { generateToken, hashToken } from './tokens';

/** A session idle longer than this is rejected even before its absolute expiry. */
export const SESSION_IDLE_TIMEOUT_MS = 24 * 60 * 60 * 1000;
/** Avoid a database write on every request: refresh last_seen_at at most this often. */
const LAST_SEEN_REFRESH_MS = 5 * 60 * 1000;

export type RevokeReason = 'logout' | 'admin' | 'password_reset' | 'deactivated' | 'user';

@Injectable()
export class SessionService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  get ttlMs(): number {
    return this.config.SESSION_TTL_HOURS * 60 * 60 * 1000;
  }

  async create(
    params: { userId: string; organizationId: string; meta: RequestMeta },
    tx: Prisma.TransactionClient = this.prisma,
  ): Promise<{ token: string; sessionId: string; expiresAt: Date }> {
    const { token, tokenHash } = generateToken();
    const expiresAt = new Date(Date.now() + this.ttlMs);
    const session = await tx.userSession.create({
      data: {
        userId: params.userId,
        organizationId: params.organizationId,
        tokenHash,
        ipAddress: params.meta.ipAddress,
        userAgent: params.meta.userAgent,
        expiresAt,
      },
      select: { id: true },
    });
    return { token, sessionId: session.id, expiresAt };
  }

  /** Resolves a raw cookie token to an AuthContext, or null if invalid for any reason. */
  async validate(token: string, now = new Date()): Promise<AuthContext | null> {
    if (!/^[A-Za-z0-9_-]{32,128}$/.test(token)) return null;

    const session = await this.prisma.userSession.findUnique({
      where: { tokenHash: hashToken(token) },
      select: {
        id: true,
        userId: true,
        organizationId: true,
        expiresAt: true,
        revokedAt: true,
        lastSeenAt: true,
        user: { select: { status: true, deletedAt: true, mustChangePassword: true } },
      },
    });
    if (!session || !isSessionUsable(session, now)) return null;

    if (now.getTime() - session.lastSeenAt.getTime() > LAST_SEEN_REFRESH_MS) {
      await this.prisma.userSession.update({
        where: { id: session.id },
        data: { lastSeenAt: now },
      });
    }

    return {
      userId: session.userId,
      organizationId: session.organizationId,
      sessionId: session.id,
      mustChangePassword: session.user.mustChangePassword,
    };
  }

  /**
   * Same checks as validate(), looked up by session ID. Used for realtime
   * tickets, which carry the session ID instead of the cookie value.
   */
  async validateById(sessionId: string, now = new Date()): Promise<AuthContext | null> {
    if (!/^[0-9a-f-]{36}$/i.test(sessionId)) return null;
    const session = await this.prisma.userSession.findUnique({
      where: { id: sessionId },
      select: {
        id: true,
        userId: true,
        organizationId: true,
        expiresAt: true,
        revokedAt: true,
        lastSeenAt: true,
        user: { select: { status: true, deletedAt: true, mustChangePassword: true } },
      },
    });
    if (!session || !isSessionUsable(session, now)) return null;
    return {
      userId: session.userId,
      organizationId: session.organizationId,
      sessionId: session.id,
      mustChangePassword: session.user.mustChangePassword,
    };
  }

  async revoke(sessionId: string, reason: RevokeReason): Promise<void> {
    await this.prisma.userSession.updateMany({
      where: { id: sessionId, revokedAt: null },
      data: { revokedAt: new Date(), revokedReason: reason },
    });
  }

  /** Revokes one of the caller's own sessions. Returns false if it is not theirs or already gone. */
  async revokeOwn(userId: string, sessionId: string): Promise<boolean> {
    const result = await this.prisma.userSession.updateMany({
      where: { id: sessionId, userId, revokedAt: null },
      data: { revokedAt: new Date(), revokedReason: 'user' },
    });
    return result.count > 0;
  }

  async revokeAllForUser(
    userId: string,
    reason: RevokeReason,
    tx: Prisma.TransactionClient = this.prisma,
  ): Promise<number> {
    const result = await tx.userSession.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date(), revokedReason: reason },
    });
    return result.count;
  }

  async listActive(auth: AuthContext, now = new Date()): Promise<SessionSummary[]> {
    const sessions = await this.prisma.userSession.findMany({
      where: {
        userId: auth.userId,
        revokedAt: null,
        expiresAt: { gt: now },
        lastSeenAt: { gt: new Date(now.getTime() - SESSION_IDLE_TIMEOUT_MS) },
      },
      orderBy: { lastSeenAt: 'desc' },
      take: 50,
    });
    return sessions.map((s) => ({
      id: s.id,
      current: s.id === auth.sessionId,
      ipAddress: s.ipAddress,
      userAgent: s.userAgent,
      createdAt: s.createdAt.toISOString(),
      lastSeenAt: s.lastSeenAt.toISOString(),
      expiresAt: s.expiresAt.toISOString(),
    }));
  }
}

export function isSessionUsable(
  session: {
    expiresAt: Date;
    revokedAt: Date | null;
    lastSeenAt: Date;
    user: { status: string; deletedAt: Date | null };
  },
  now: Date,
): boolean {
  return (
    session.revokedAt === null &&
    session.expiresAt > now &&
    now.getTime() - session.lastSeenAt.getTime() <= SESSION_IDLE_TIMEOUT_MS &&
    session.user.status === 'ACTIVE' &&
    session.user.deletedAt === null
  );
}
