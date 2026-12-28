import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import {
  ERROR_CODES,
  PERMISSION_KEYS,
  type AuthUser,
  type QuickLoginUser,
} from '@hey/shared-types';
import { PermissionsService } from '../permissions/permissions.service';
import { TwoFactorService } from './two-factor.service';
import type {
  AcceptInvitationInput,
  ChangePasswordInput,
  ForgotPasswordInput,
  LoginInput,
  QuickLoginInput,
  ResetPasswordInput,
} from '@hey/shared-validation';
import { AuditService } from '../audit/audit.service';
import { AppException } from '../common/http/app-exception';
import type { RequestMeta } from '../common/http/request-context';
import { APP_CONFIG, type AppConfig } from '../config/config.module';
import { MailService } from '../mail/mail.service';
import { passwordResetEmail } from '../mail/templates';
import { PrismaService } from '../prisma/prisma.service';
import type { AuthContext } from './auth-context';
import { LoginAttemptsService } from './login-attempts.service';
import { PasswordService } from './password.service';
import { SessionService } from './session.service';
import { generateToken, hashToken } from './tokens';

export const RESET_TOKEN_TTL_MINUTES = 30;

const INVALID_CREDENTIALS = 'The email or password is incorrect.';
const INVALID_LINK = 'This link is invalid or has expired. Request a new one.';

const authUserSelect = {
  id: true,
  name: true,
  email: true,
  avatarUrl: true,
  timezone: true,
  totpEnabledAt: true,
  mustChangePassword: true,
  organization: { select: { id: true, name: true, slug: true, timezone: true } },
} as const;

export interface IssuedSession {
  user: AuthUser;
  session: { token: string; sessionId: string; expiresAt: Date };
}

/** Password accepted but 2FA is on: no session until the second step (P1-10). */
export interface TwoFactorChallengeIssued {
  challenge: { challengeToken: string; expiresAt: Date };
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordService,
    private readonly sessions: SessionService,
    private readonly attempts: LoginAttemptsService,
    private readonly audit: AuditService,
    private readonly mail: MailService,
    private readonly permissions: PermissionsService,
    private readonly twoFactor: TwoFactorService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  async login(
    input: LoginInput,
    meta: RequestMeta,
  ): Promise<IssuedSession | TwoFactorChallengeIssued> {
    const retryAfter = await this.attempts.retryAfterMs(input.email);
    if (retryAfter > 0) {
      const minutes = Math.max(1, Math.ceil(retryAfter / 60_000));
      throw new AppException(
        ERROR_CODES.RATE_LIMITED,
        `Too many failed attempts. Try again in ${minutes} minute${minutes === 1 ? '' : 's'}.`,
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const candidates = await this.prisma.user.findMany({
      where: {
        email: input.email,
        deletedAt: null,
        ...(input.organizationSlug ? { organization: { slug: input.organizationSlug } } : {}),
      },
      select: {
        id: true,
        organizationId: true,
        status: true,
        passwordHash: true,
        totpEnabledAt: true,
      },
      take: 2,
    });
    // One email in several organizations needs an explicit organization (SaaS-ready, ADR 003).
    const user = candidates.length === 1 ? candidates[0]! : null;

    const passwordOk = await this.passwords.verify(user?.passwordHash ?? null, input.password);
    if (!user || !passwordOk || user.status !== 'ACTIVE') {
      await this.attempts.recordFailure(input.email);
      if (user) {
        await this.audit.recordSafely({
          organizationId: user.organizationId,
          actorUserId: user.id,
          action: 'auth.login.failed',
          resourceType: 'user',
          resourceId: user.id,
          meta,
          metadata: {
            reason: !passwordOk ? 'bad_password' : `status_${user.status.toLowerCase()}`,
          },
        });
      }
      throw AppException.unauthenticated(INVALID_CREDENTIALS);
    }

    await this.attempts.reset(input.email);

    // 2FA on: the password step is done, but no session yet (P1-10).
    if (user.totpEnabledAt) {
      const challenge = await this.twoFactor.createChallenge(user);
      await this.audit.recordSafely({
        organizationId: user.organizationId,
        actorUserId: user.id,
        action: 'auth.2fa.challenge_issued',
        resourceType: 'user',
        resourceId: user.id,
        meta,
      });
      return { challenge };
    }

    const session = await this.prisma.$transaction(async (tx) => {
      const issued = await this.sessions.create(
        { userId: user.id, organizationId: user.organizationId, meta },
        tx,
      );
      const rehash = this.passwords.needsRehash(user.passwordHash!)
        ? await this.passwords.hash(input.password)
        : undefined;
      await tx.user.update({
        where: { id: user.id },
        data: { lastLoginAt: new Date(), ...(rehash ? { passwordHash: rehash } : {}) },
      });
      await this.audit.record(
        {
          organizationId: user.organizationId,
          actorUserId: user.id,
          action: 'auth.login.succeeded',
          resourceType: 'session',
          resourceId: issued.sessionId,
          meta,
        },
        tx,
      );
      return issued;
    });

    return { user: await this.me(user.id), session };
  }

  /**
   * Local testing aid: active accounts of the quick-login organization.
   * 404 unless QUICK_LOGIN_ENABLED=true (never possible in production).
   */
  async listQuickLoginUsers(): Promise<QuickLoginUser[]> {
    const organizationSlug = this.quickLoginOrganization();
    const users = await this.prisma.user.findMany({
      where: { deletedAt: null, status: 'ACTIVE', organization: { slug: organizationSlug } },
      orderBy: [{ name: 'asc' }, { email: 'asc' }],
      select: {
        id: true,
        name: true,
        email: true,
        status: true,
        roles: { select: { role: { select: { name: true } } }, orderBy: { role: { name: 'asc' } } },
      },
    });
    return users.map((user) => ({
      id: user.id,
      name: user.name,
      email: user.email,
      status: user.status,
      roles: user.roles.map((row) => row.role.name),
    }));
  }

  /**
   * Signs in an active user of the quick-login organization without a
   * password. Local testing only; everyone else gets the generic 401.
   */
  async quickLogin(input: QuickLoginInput, meta: RequestMeta): Promise<IssuedSession> {
    const organizationSlug = this.quickLoginOrganization();
    const user = await this.prisma.user.findFirst({
      where: {
        email: input.email,
        deletedAt: null,
        status: 'ACTIVE',
        organization: { slug: organizationSlug },
      },
      select: { id: true, organizationId: true },
    });
    if (!user) throw AppException.unauthenticated('That account cannot sign in.');

    const session = await this.prisma.$transaction(async (tx) => {
      const issued = await this.sessions.create(
        { userId: user.id, organizationId: user.organizationId, meta },
        tx,
      );
      await tx.user.update({
        where: { id: user.id },
        data: { lastLoginAt: new Date() },
      });
      await this.audit.record(
        {
          organizationId: user.organizationId,
          actorUserId: user.id,
          action: 'auth.login.succeeded',
          resourceType: 'session',
          resourceId: issued.sessionId,
          meta,
          metadata: { quickLogin: true },
        },
        tx,
      );
      return issued;
    });

    return { user: await this.me(user.id), session };
  }

  async logout(auth: AuthContext, meta: RequestMeta): Promise<void> {
    await this.sessions.revoke(auth.sessionId, 'logout');
    await this.audit.recordSafely({
      organizationId: auth.organizationId,
      actorUserId: auth.userId,
      action: 'auth.logout',
      resourceType: 'session',
      resourceId: auth.sessionId,
      meta,
    });
  }

  async me(userId: string): Promise<AuthUser> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: authUserSelect,
    });
    if (!user) throw AppException.unauthenticated();
    const permissions = await this.permissions.forUser({
      userId,
      organizationId: user.organization.id,
    });
    // Expose only whether 2FA is on, never the TOTP fields themselves.
    const { totpEnabledAt, mustChangePassword, ...profile } = user;
    return {
      ...profile,
      permissions: PERMISSION_KEYS.filter((key) => permissions.has(key)),
      twoFactorEnabled: totpEnabledAt !== null,
      mustChangePassword,
    };
  }

  async changePassword(
    auth: AuthContext,
    input: ChangePasswordInput,
    meta: RequestMeta,
  ): Promise<void> {
    const user = await this.prisma.user.findUnique({
      where: { id: auth.userId },
      select: { id: true, organizationId: true, passwordHash: true, status: true },
    });
    if (!user || user.status !== 'ACTIVE') throw AppException.unauthenticated();
    const currentOk = await this.passwords.verify(user.passwordHash, input.currentPassword);
    if (!currentOk) {
      throw AppException.validation([
        { path: 'currentPassword', message: 'The current password is incorrect' },
      ]);
    }
    const passwordHash = await this.passwords.hash(input.newPassword);
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: user.id },
        data: { passwordHash, mustChangePassword: false },
      });
      await this.audit.record(
        {
          organizationId: user.organizationId,
          actorUserId: user.id,
          action: 'auth.password.changed',
          resourceType: 'user',
          resourceId: user.id,
          meta,
        },
        tx,
      );
    });
  }

  /**
   * Always succeeds from the caller's view. Email is sent in the background so
   * timing does not reveal whether the account exists.
   */
  async forgotPassword(input: ForgotPasswordInput, meta: RequestMeta): Promise<void> {
    const users = await this.prisma.user.findMany({
      where: { email: input.email, status: 'ACTIVE', deletedAt: null },
      select: { id: true, organizationId: true, name: true, email: true },
      take: 5,
    });

    for (const user of users) {
      const { token, tokenHash } = generateToken();
      await this.prisma.$transaction(async (tx) => {
        // Only the newest link works.
        await tx.passwordResetToken.updateMany({
          where: { userId: user.id, usedAt: null },
          data: { usedAt: new Date() },
        });
        await tx.passwordResetToken.create({
          data: {
            organizationId: user.organizationId,
            userId: user.id,
            tokenHash,
            requestedIp: meta.ipAddress,
            expiresAt: new Date(Date.now() + RESET_TOKEN_TTL_MINUTES * 60_000),
          },
        });
        await this.audit.record(
          {
            organizationId: user.organizationId,
            actorUserId: null,
            action: 'auth.password_reset.requested',
            resourceType: 'user',
            resourceId: user.id,
            meta,
          },
          tx,
        );
      });

      const url = new URL('/reset-password', this.config.WEB_APP_URL);
      url.searchParams.set('token', token);
      this.mail.sendInBackground(
        passwordResetEmail({
          to: user.email,
          name: user.name,
          url: url.toString(),
          expiresInMinutes: RESET_TOKEN_TTL_MINUTES,
        }),
        'password_reset',
      );
    }
  }

  /** Sets a new password and revokes every existing session for the user. */
  async resetPassword(input: ResetPasswordInput, meta: RequestMeta): Promise<void> {
    const record = await this.prisma.passwordResetToken.findUnique({
      where: { tokenHash: hashToken(input.token) },
      select: {
        id: true,
        userId: true,
        organizationId: true,
        usedAt: true,
        expiresAt: true,
        user: { select: { status: true, deletedAt: true, email: true } },
      },
    });
    if (
      !record ||
      record.usedAt ||
      record.expiresAt <= new Date() ||
      record.user.status !== 'ACTIVE' ||
      record.user.deletedAt
    ) {
      throw AppException.validation([{ path: 'token', message: INVALID_LINK }], INVALID_LINK);
    }

    const passwordHash = await this.passwords.hash(input.password);
    await this.prisma.$transaction(async (tx) => {
      // Conditional update makes the token single-use even under concurrent requests.
      const claimed = await tx.passwordResetToken.updateMany({
        where: { id: record.id, usedAt: null },
        data: { usedAt: new Date() },
      });
      if (claimed.count !== 1) {
        throw AppException.validation([{ path: 'token', message: INVALID_LINK }], INVALID_LINK);
      }
      await tx.user.update({ where: { id: record.userId }, data: { passwordHash } });
      const revoked = await this.sessions.revokeAllForUser(record.userId, 'password_reset', tx);
      await this.audit.record(
        {
          organizationId: record.organizationId,
          actorUserId: record.userId,
          action: 'auth.password_reset.completed',
          resourceType: 'user',
          resourceId: record.userId,
          meta,
          metadata: { sessionsRevoked: revoked },
        },
        tx,
      );
    });
    // A fresh password clears any login backoff left by the forgotten one.
    await this.attempts.reset(record.user.email);
  }

  /** Activates an invited account, sets its password and signs the user in. */
  async acceptInvitation(input: AcceptInvitationInput, meta: RequestMeta): Promise<IssuedSession> {
    const invitation = await this.prisma.userInvitation.findUnique({
      where: { tokenHash: hashToken(input.token) },
      select: {
        id: true,
        userId: true,
        organizationId: true,
        acceptedAt: true,
        revokedAt: true,
        expiresAt: true,
        user: { select: { status: true, deletedAt: true } },
      },
    });
    if (
      !invitation ||
      invitation.acceptedAt ||
      invitation.revokedAt ||
      invitation.expiresAt <= new Date() ||
      invitation.user.status !== 'INVITED' ||
      invitation.user.deletedAt
    ) {
      throw AppException.validation([{ path: 'token', message: INVALID_LINK }], INVALID_LINK);
    }

    const passwordHash = await this.passwords.hash(input.password);
    const session = await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.userInvitation.updateMany({
        where: { id: invitation.id, acceptedAt: null, revokedAt: null },
        data: { acceptedAt: new Date() },
      });
      if (claimed.count !== 1) {
        throw AppException.validation([{ path: 'token', message: INVALID_LINK }], INVALID_LINK);
      }
      await tx.user.update({
        where: { id: invitation.userId },
        data: {
          passwordHash,
          status: 'ACTIVE',
          lastLoginAt: new Date(),
          ...(input.name ? { name: input.name } : {}),
        },
      });
      const issued = await this.sessions.create(
        { userId: invitation.userId, organizationId: invitation.organizationId, meta },
        tx,
      );
      await this.audit.record(
        {
          organizationId: invitation.organizationId,
          actorUserId: invitation.userId,
          action: 'auth.invitation.accepted',
          resourceType: 'user',
          resourceId: invitation.userId,
          meta,
        },
        tx,
      );
      return issued;
    });

    return { user: await this.me(invitation.userId), session };
  }

  /**
   * The organization quick login is limited to, or 404 when quick login is
   * off. The production check repeats the startup rule as a second guard.
   */
  private quickLoginOrganization(): string {
    const { QUICK_LOGIN_ENABLED, QUICK_LOGIN_ORGANIZATION, NODE_ENV } = this.config;
    if (!QUICK_LOGIN_ENABLED || !QUICK_LOGIN_ORGANIZATION || NODE_ENV === 'production') {
      throw AppException.notFound();
    }
    return QUICK_LOGIN_ORGANIZATION;
  }
}
