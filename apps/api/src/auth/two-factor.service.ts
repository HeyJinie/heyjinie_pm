import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { ERROR_CODES, type RecoveryCodes, type TwoFactorSetup } from '@hey/shared-types';
import type { DisableTwoFactorInput, VerifyTwoFactorInput } from '@hey/shared-validation';
import { AuditService } from '../audit/audit.service';
import { AppException } from '../common/http/app-exception';
import type { RequestMeta } from '../common/http/request-context';
import { APP_CONFIG, type AppConfig } from '../config/config.module';
import { PrismaService } from '../prisma/prisma.service';
import type { AuthContext } from './auth-context';
import { PasswordService } from './password.service';
import { decryptSecret, encryptSecret } from './secret-box';
import { SessionService } from './session.service';
import { generateToken, hashToken } from './tokens';
import {
  base32Encode,
  generateRecoveryCodes,
  generateTotpSecret,
  normalizeRecoveryCode,
  otpauthUrl,
  verifyTotp,
} from './totp';

export const CHALLENGE_TTL_MS = 5 * 60_000;
export const CHALLENGE_MAX_ATTEMPTS = 5;
const ISSUER = 'Heyjinie PM';
const INVALID_CHALLENGE = 'That code is not valid. Sign in again if this keeps happening.';

type CodeCheck =
  | { ok: true; method: 'totp'; step: number }
  | { ok: true; method: 'recovery_code'; recoveryCodeId: string }
  | { ok: false };

/**
 * Optional TOTP two-factor sign-in (P1-10, PRD 4.1).
 * Seeds are encrypted at rest; recovery codes and challenge tokens are stored
 * only as hashes; accepted TOTP steps are remembered so a code works once.
 */
@Injectable()
export class TwoFactorService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordService,
    private readonly sessions: SessionService,
    private readonly audit: AuditService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  /** Step 1: a new secret for the authenticator app. 2FA stays off until confirmed. */
  async setup(auth: AuthContext): Promise<TwoFactorSetup> {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: auth.userId },
      select: { email: true, totpEnabledAt: true },
    });
    if (user.totpEnabledAt) {
      throw AppException.conflict(
        'Two-step sign-in is already on. Turn it off first to set it up again.',
      );
    }
    const secret = generateTotpSecret();
    await this.prisma.user.update({
      where: { id: auth.userId },
      data: { totpPendingSecret: encryptSecret(secret, this.config.SESSION_SECRET) },
    });
    return { secret: base32Encode(secret), otpauthUrl: otpauthUrl(secret, user.email, ISSUER) };
  }

  /** Step 2: confirm a code from the app; turns 2FA on and returns recovery codes once. */
  async enable(auth: AuthContext, code: string, meta: RequestMeta): Promise<RecoveryCodes> {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: auth.userId },
      select: { totpPendingSecret: true, totpEnabledAt: true },
    });
    if (user.totpEnabledAt) throw AppException.conflict('Two-step sign-in is already on.');
    if (!user.totpPendingSecret) {
      throw AppException.validation([{ path: 'code', message: 'Start the setup first' }]);
    }
    const result = verifyTotp(
      decryptSecret(user.totpPendingSecret, this.config.SESSION_SECRET),
      code,
    );
    if (!result.ok) {
      throw AppException.validation(
        [
          {
            path: 'code',
            message: 'That code is not right. Check the time on your phone and try again.',
          },
        ],
        'That code is not right.',
      );
    }
    const recoveryCodes = generateRecoveryCodes();
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: auth.userId },
        data: {
          totpSecret: user.totpPendingSecret,
          totpPendingSecret: null,
          totpEnabledAt: new Date(),
          totpLastUsedStep: result.step,
        },
      });
      await this.replaceRecoveryCodes(tx, auth, recoveryCodes);
      await this.audit.record(
        {
          organizationId: auth.organizationId,
          actorUserId: auth.userId,
          action: 'auth.2fa.enabled',
          resourceType: 'user',
          resourceId: auth.userId,
          meta,
        },
        tx,
      );
    });
    return { recoveryCodes };
  }

  /** After a correct password: a short-lived, single-use second step. */
  async createChallenge(user: {
    id: string;
    organizationId: string;
  }): Promise<{ challengeToken: string; expiresAt: Date }> {
    const { token, tokenHash } = generateToken();
    const expiresAt = new Date(Date.now() + CHALLENGE_TTL_MS);
    await this.prisma.twoFactorChallenge.create({
      data: { organizationId: user.organizationId, userId: user.id, tokenHash, expiresAt },
    });
    return { challengeToken: token, expiresAt };
  }

  /**
   * Completes sign-in with a TOTP or recovery code. Every failure looks the
   * same to the caller; after 5 wrong codes the challenge is dead.
   */
  async verify(
    input: VerifyTwoFactorInput,
    meta: RequestMeta,
  ): Promise<{ userId: string; session: { token: string; sessionId: string; expiresAt: Date } }> {
    const challenge = await this.prisma.twoFactorChallenge.findUnique({
      where: { tokenHash: hashToken(input.challengeToken) },
      include: {
        user: {
          select: { status: true, deletedAt: true, totpSecret: true, totpLastUsedStep: true },
        },
      },
    });
    const now = new Date();
    if (
      !challenge ||
      challenge.usedAt ||
      challenge.expiresAt <= now ||
      challenge.attempts >= CHALLENGE_MAX_ATTEMPTS ||
      challenge.user.status !== 'ACTIVE' ||
      challenge.user.deletedAt ||
      !challenge.user.totpSecret
    ) {
      throw AppException.unauthenticated(INVALID_CHALLENGE);
    }

    const check = await this.checkCode(challenge.userId, challenge.user, input.code);
    if (!check.ok) {
      await this.prisma.twoFactorChallenge.update({
        where: { id: challenge.id },
        data: { attempts: { increment: 1 } },
      });
      await this.audit.recordSafely({
        organizationId: challenge.organizationId,
        actorUserId: challenge.userId,
        action: 'auth.2fa.failed',
        resourceType: 'user',
        resourceId: challenge.userId,
        meta,
      });
      throw AppException.unauthenticated(INVALID_CHALLENGE);
    }

    const session = await this.prisma.$transaction(async (tx) => {
      // Conditional updates make the challenge, the TOTP step and the
      // recovery code single-use even under concurrent requests.
      const claimed = await tx.twoFactorChallenge.updateMany({
        where: {
          id: challenge.id,
          usedAt: null,
          expiresAt: { gt: now },
          attempts: { lt: CHALLENGE_MAX_ATTEMPTS },
        },
        data: { usedAt: now },
      });
      if (claimed.count !== 1) throw AppException.unauthenticated(INVALID_CHALLENGE);
      await this.consume(tx, challenge.userId, check);

      const issued = await this.sessions.create(
        { userId: challenge.userId, organizationId: challenge.organizationId, meta },
        tx,
      );
      await tx.user.update({ where: { id: challenge.userId }, data: { lastLoginAt: now } });
      await this.audit.record(
        {
          organizationId: challenge.organizationId,
          actorUserId: challenge.userId,
          action: 'auth.login.succeeded',
          resourceType: 'session',
          resourceId: issued.sessionId,
          meta,
          metadata: { twoFactor: check.method },
        },
        tx,
      );
      return issued;
    });
    return { userId: challenge.userId, session };
  }

  /** Turning 2FA off needs the password and a current code. */
  async disable(auth: AuthContext, input: DisableTwoFactorInput, meta: RequestMeta): Promise<void> {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: auth.userId },
      select: { passwordHash: true, totpSecret: true, totpLastUsedStep: true },
    });
    if (!user.totpSecret) throw AppException.conflict('Two-step sign-in is already off.');
    if (!(await this.passwords.verify(user.passwordHash, input.password))) {
      throw AppException.unauthenticated('Your password is incorrect.');
    }
    const check = await this.checkCode(auth.userId, user, input.code);
    if (!check.ok) {
      throw AppException.validation(
        [{ path: 'code', message: 'That code is not right.' }],
        'That code is not right.',
      );
    }
    await this.prisma.$transaction(async (tx) => {
      await this.consume(tx, auth.userId, check);
      await this.clear(tx, auth.userId);
      await this.audit.record(
        {
          organizationId: auth.organizationId,
          actorUserId: auth.userId,
          action: 'auth.2fa.disabled',
          resourceType: 'user',
          resourceId: auth.userId,
          meta,
        },
        tx,
      );
    });
  }

  /** New set of recovery codes; the old ones stop working. */
  async regenerateRecoveryCodes(
    auth: AuthContext,
    code: string,
    meta: RequestMeta,
  ): Promise<RecoveryCodes> {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: auth.userId },
      select: { totpSecret: true, totpLastUsedStep: true },
    });
    if (!user.totpSecret) throw AppException.conflict('Turn on two-step sign-in first.');
    const check = await this.checkCode(auth.userId, user, code);
    if (!check.ok) {
      throw AppException.validation(
        [{ path: 'code', message: 'That code is not right.' }],
        'That code is not right.',
      );
    }
    const recoveryCodes = generateRecoveryCodes();
    await this.prisma.$transaction(async (tx) => {
      await this.consume(tx, auth.userId, check);
      await this.replaceRecoveryCodes(tx, auth, recoveryCodes);
      await this.audit.record(
        {
          organizationId: auth.organizationId,
          actorUserId: auth.userId,
          action: 'auth.2fa.recovery_codes_regenerated',
          resourceType: 'user',
          resourceId: auth.userId,
          meta,
        },
        tx,
      );
    });
    return { recoveryCodes };
  }

  /** Admin help for a lost phone: turns 2FA off for an employee in the same organization. */
  async adminReset(actor: AuthContext, userId: string, meta: RequestMeta): Promise<void> {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, organizationId: actor.organizationId, deletedAt: null },
      select: { id: true },
    });
    if (!user) throw AppException.notFound('Employee not found.');
    await this.prisma.$transaction(async (tx) => {
      await this.clear(tx, userId);
      await this.audit.record(
        {
          organizationId: actor.organizationId,
          actorUserId: actor.userId,
          action: 'user.2fa.reset',
          resourceType: 'user',
          resourceId: userId,
          meta,
        },
        tx,
      );
    });
  }

  // ----- helpers -----

  /** Six digits → TOTP; anything else → recovery code. Nothing is consumed here. */
  private async checkCode(
    userId: string,
    user: { totpSecret: string | null; totpLastUsedStep: number | null },
    input: string,
  ): Promise<CodeCheck> {
    if (!user.totpSecret) return { ok: false };
    if (/^\d{6}$/.test(input.replace(/\s/g, ''))) {
      const result = verifyTotp(decryptSecret(user.totpSecret, this.config.SESSION_SECRET), input, {
        lastUsedStep: user.totpLastUsedStep,
      });
      return result.ok ? { ok: true, method: 'totp', step: result.step } : { ok: false };
    }
    const normalized = normalizeRecoveryCode(input);
    if (normalized.length !== 10) return { ok: false };
    const row = await this.prisma.userRecoveryCode.findFirst({
      where: { userId, codeHash: hashToken(normalized), usedAt: null },
      select: { id: true },
    });
    return row ? { ok: true, method: 'recovery_code', recoveryCodeId: row.id } : { ok: false };
  }

  private async consume(
    tx: Prisma.TransactionClient,
    userId: string,
    check: CodeCheck,
  ): Promise<void> {
    if (!check.ok) return;
    if (check.method === 'totp') {
      const updated = await tx.user.updateMany({
        where: {
          id: userId,
          OR: [{ totpLastUsedStep: null }, { totpLastUsedStep: { lt: check.step } }],
        },
        data: { totpLastUsedStep: check.step },
      });
      if (updated.count !== 1) throw replayed();
    } else {
      const used = await tx.userRecoveryCode.updateMany({
        where: { id: check.recoveryCodeId, usedAt: null },
        data: { usedAt: new Date() },
      });
      if (used.count !== 1) throw replayed();
    }
  }

  private async replaceRecoveryCodes(
    tx: Prisma.TransactionClient,
    auth: AuthContext,
    codes: string[],
  ) {
    await tx.userRecoveryCode.deleteMany({ where: { userId: auth.userId } });
    await tx.userRecoveryCode.createMany({
      data: codes.map((code) => ({
        organizationId: auth.organizationId,
        userId: auth.userId,
        codeHash: hashToken(normalizeRecoveryCode(code)),
      })),
    });
  }

  private async clear(tx: Prisma.TransactionClient, userId: string) {
    await tx.user.update({
      where: { id: userId },
      data: {
        totpSecret: null,
        totpPendingSecret: null,
        totpEnabledAt: null,
        totpLastUsedStep: null,
      },
    });
    await tx.userRecoveryCode.deleteMany({ where: { userId } });
    await tx.twoFactorChallenge.updateMany({
      where: { userId, usedAt: null },
      data: { usedAt: new Date() },
    });
  }
}

function replayed(): AppException {
  return new AppException(ERROR_CODES.UNAUTHENTICATED, INVALID_CHALLENGE, HttpStatus.UNAUTHORIZED);
}
