/**
 * TDD spec for optional TOTP two-factor sign-in (P1-10, PRD 4.1 / 9.1),
 * written before the implementation.
 *
 * Flow: set up (secret + QR URL) → confirm with a code (recovery codes shown
 * once) → password sign-in returns a short-lived challenge instead of a
 * session → a TOTP or recovery code completes it.
 */
import type { NestExpressApplication } from '@nestjs/platform-express';
import request, { type Response } from 'supertest';
import { PasswordService } from '../src/auth/password.service';
import { base32Decode, totpAt } from '../src/auth/totp';
import { PermissionsService } from '../src/permissions/permissions.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { authHeaders, createTestApp, parseSetCookies, uniqueSuffix } from './helpers';

const PASSWORD = 'correct horse battery staple';
type Headers = ReturnType<typeof authHeaders>;

describe('Two-factor sign-in (e2e)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  const suffix = uniqueSuffix();
  const http = () => request(app.getHttpServer());
  const email = (name: string) => `${name}.${suffix}@e2e.test`;
  const ids: Record<string, string> = {};

  /** A valid code `offsetSteps` × 30 s from now (±1 is inside the drift window). */
  const code = (secret: string, offsetSteps = 0) =>
    totpAt(base32Decode(secret), new Date(Date.now() + offsetSteps * 30_000));

  /** Lets a test use another fresh code: clears replay protection for one user. */
  const clearReplay = (userId: string) =>
    prisma.$executeRaw`UPDATE users SET totp_last_used_step = NULL WHERE id = ${userId}::uuid`;

  const login = (name: string, password = PASSWORD) =>
    http()
      .post('/api/v1/auth/login')
      .send({ email: email(name), password });

  async function makeUser(organizationId: string, name: string, roleKey: string) {
    const user = await prisma.user.create({
      data: {
        organizationId,
        name,
        email: email(name),
        status: 'ACTIVE',
        passwordHash: await app.get(PasswordService).hash(PASSWORD),
      },
    });
    const role = await prisma.role.findUniqueOrThrow({
      where: { organizationId_key: { organizationId, key: roleKey } },
    });
    await prisma.userRole.create({ data: { organizationId, userId: user.id, roleId: role.id } });
    ids[name] = user.id;
  }

  async function signedIn(name: string): Promise<Headers> {
    return authHeaders(await login(name).expect(200));
  }

  /** Runs setup + enable for a user; returns the base32 secret and recovery codes. */
  async function enable(headers: Headers) {
    const setup = await http().post('/api/v1/auth/2fa/setup').set(headers).expect(200);
    const secret = setup.body.data.secret as string;
    const res = await http()
      .post('/api/v1/auth/2fa/enable')
      .set(headers)
      .send({ code: code(secret) })
      .expect(200);
    return { secret, recoveryCodes: res.body.data.recoveryCodes as string[] };
  }

  const challengeOf = (res: Response) => res.body.data.challengeToken as string;

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    const permissions = app.get(PermissionsService);
    await permissions.syncCatalogue();
    const orgId = (
      await prisma.organization.create({ data: { name: `2FA ${suffix}`, slug: `tfa-${suffix}` } })
    ).id;
    await permissions.ensureSystemRoles(orgId);
    for (const name of ['amy', 'ben', 'cat', 'dev2', 'eve', 'fay'])
      await makeUser(orgId, name, 'developer');
    await makeUser(orgId, 'admin', 'org_admin');
  });

  afterAll(async () => {
    await app?.close();
  });

  describe('setup', () => {
    it('returns a secret and an otpauth URL, but does not turn 2FA on yet', async () => {
      const headers = await signedIn('amy');
      const res = await http().post('/api/v1/auth/2fa/setup').set(headers).expect(200);
      expect(res.body.data.secret).toMatch(/^[A-Z2-7]{32}$/);
      expect(res.body.data.otpauthUrl).toMatch(/^otpauth:\/\/totp\//);
      expect(res.body.data.otpauthUrl).toContain(encodeURIComponent(email('amy')));

      const me = await http().get('/api/v1/auth/me').set(headers).expect(200);
      expect(me.body.data.twoFactorEnabled).toBe(false);
      // Password alone still signs in until setup is confirmed.
      expect(parseSetCookies(await login('amy').expect(200)).hey_session).toBeDefined();
    });

    it('requires sign-in and CSRF', async () => {
      await http().post('/api/v1/auth/2fa/setup').expect(401);
      const { Cookie } = await signedIn('amy');
      await http().post('/api/v1/auth/2fa/setup').set('Cookie', Cookie).expect(403);
    });

    it('rejects a wrong confirmation code and keeps 2FA off', async () => {
      const headers = await signedIn('amy');
      await http().post('/api/v1/auth/2fa/setup').set(headers).expect(200);
      const res = await http()
        .post('/api/v1/auth/2fa/enable')
        .set(headers)
        .send({ code: '000000' })
        .expect(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
      const me = await http().get('/api/v1/auth/me').set(headers).expect(200);
      expect(me.body.data.twoFactorEnabled).toBe(false);
    });

    it('enables with a valid code and shows 10 recovery codes once', async () => {
      const headers = await signedIn('amy');
      const { recoveryCodes } = await enable(headers);
      expect(recoveryCodes).toHaveLength(10);
      const me = await http().get('/api/v1/auth/me').set(headers).expect(200);
      expect(me.body.data.twoFactorEnabled).toBe(true);
      // Secrets are encrypted at rest and never returned again.
      const row = await prisma.$queryRaw<{ totp_secret: string | null }[]>`
        SELECT totp_secret FROM users WHERE id = ${ids.amy}::uuid`;
      expect(row[0]?.totp_secret).toBeTruthy();
      expect(JSON.stringify(me.body)).not.toMatch(/totp|secret|recovery/i);
      // Setting up again while enabled is refused.
      await http().post('/api/v1/auth/2fa/setup').set(headers).expect(409);
    });
  });

  describe('sign-in with 2FA on', () => {
    let secret: string;
    let recoveryCodes: string[];

    beforeAll(async () => {
      ({ secret, recoveryCodes } = await enable(await signedIn('ben')));
      await clearReplay(ids.ben!);
    });

    it('returns a challenge instead of a session after the password', async () => {
      const res = await login('ben').expect(200);
      expect(res.body.data).toMatchObject({ twoFactorRequired: true });
      expect(res.body.data.challengeToken).toMatch(/^[A-Za-z0-9_-]{32,}$/);
      expect(res.body.data.user).toBeUndefined();
      expect(parseSetCookies(res).hey_session).toBeUndefined();
    });

    it('still gives the generic error for a wrong password (no 2FA hint)', async () => {
      const res = await login('ben', 'not the password at all').expect(401);
      expect(res.body.data).toBeUndefined();
      expect(res.body.error.message).toBe('The email or password is incorrect.');
    });

    it('completes sign-in with a valid code and refuses to replay it', async () => {
      const valid = code(secret);
      const ok = await http()
        .post('/api/v1/auth/2fa/verify')
        .send({ challengeToken: challengeOf(await login('ben')), code: valid })
        .expect(200);
      expect(ok.body.data.user.email).toBe(email('ben'));
      await http().get('/api/v1/auth/me').set(authHeaders(ok)).expect(200);

      // Same code again on a fresh challenge: replay, refused.
      await http()
        .post('/api/v1/auth/2fa/verify')
        .send({ challengeToken: challengeOf(await login('ben')), code: valid })
        .expect(401);
    });

    it('accepts a recovery code exactly once', async () => {
      const recovery = recoveryCodes[0]!;
      await http()
        .post('/api/v1/auth/2fa/verify')
        .send({ challengeToken: challengeOf(await login('ben')), code: recovery.toUpperCase() })
        .expect(200);
      await http()
        .post('/api/v1/auth/2fa/verify')
        .send({ challengeToken: challengeOf(await login('ben')), code: recovery })
        .expect(401);
    });

    it('cannot reuse a challenge after it succeeded', async () => {
      await clearReplay(ids.ben!);
      const challengeToken = challengeOf(await login('ben'));
      await http()
        .post('/api/v1/auth/2fa/verify')
        .send({ challengeToken, code: recoveryCodes[1] })
        .expect(200);
      await http()
        .post('/api/v1/auth/2fa/verify')
        .send({ challengeToken, code: recoveryCodes[2] })
        .expect(401);
    });

    it('locks a challenge after 5 wrong codes', async () => {
      await clearReplay(ids.ben!);
      const challengeToken = challengeOf(await login('ben'));
      for (let i = 0; i < 5; i += 1) {
        await http()
          .post('/api/v1/auth/2fa/verify')
          .send({ challengeToken, code: '000000' })
          .expect(401);
      }
      await http()
        .post('/api/v1/auth/2fa/verify')
        .send({ challengeToken, code: code(secret) })
        .expect(401);
    });

    it('rejects an expired challenge', async () => {
      await clearReplay(ids.ben!);
      const challengeToken = challengeOf(await login('ben'));
      await prisma.$executeRaw`
        UPDATE two_factor_challenges SET expires_at = now() - interval '1 second'
        WHERE user_id = ${ids.ben}::uuid AND used_at IS NULL`;
      await http()
        .post('/api/v1/auth/2fa/verify')
        .send({ challengeToken, code: code(secret) })
        .expect(401);
    });

    it('rejects made-up challenge tokens and malformed input', async () => {
      await http()
        .post('/api/v1/auth/2fa/verify')
        .send({ challengeToken: 'x'.repeat(43), code: '123456' })
        .expect(401);
      await http().post('/api/v1/auth/2fa/verify').send({ code: '123456' }).expect(400);
    });

    it('records audit entries without secrets', async () => {
      const actions = await prisma.auditLog.findMany({
        where: { actorUserId: ids.ben },
        select: { action: true, metadata: true },
      });
      const names = actions.map((a) => a.action);
      expect(names).toEqual(
        expect.arrayContaining(['auth.2fa.enabled', 'auth.login.succeeded', 'auth.2fa.failed']),
      );
      expect(
        actions.some(
          (a) =>
            a.action === 'auth.login.succeeded' &&
            (a.metadata as { twoFactor?: string }).twoFactor === 'recovery_code',
        ),
      ).toBe(true);
      expect(JSON.stringify(actions)).not.toContain(secret);
      expect(JSON.stringify(actions)).not.toContain(recoveryCodes[3]!);
    });
  });

  describe('managing 2FA', () => {
    it('regenerates recovery codes with a valid code; old ones stop working', async () => {
      const headers = await signedIn('cat');
      const { secret, recoveryCodes: oldCodes } = await enable(headers);
      await clearReplay(ids.cat!);
      const res = await http()
        .post('/api/v1/auth/2fa/recovery-codes')
        .set(headers)
        .send({ code: code(secret) })
        .expect(200);
      const fresh = res.body.data.recoveryCodes as string[];
      expect(fresh).toHaveLength(10);
      expect(fresh).not.toContain(oldCodes[0]);
      await http()
        .post('/api/v1/auth/2fa/verify')
        .send({ challengeToken: challengeOf(await login('cat')), code: oldCodes[0] })
        .expect(401);
      await http()
        .post('/api/v1/auth/2fa/verify')
        .send({ challengeToken: challengeOf(await login('cat')), code: fresh[0] })
        .expect(200);
    });

    it('turns off only with the password and a valid code', async () => {
      const headers = await signedIn('dev2');
      const { secret } = await enable(headers);
      await clearReplay(ids.dev2!);
      await http()
        .post('/api/v1/auth/2fa/disable')
        .set(headers)
        .send({ password: 'wrong password entirely', code: code(secret) })
        .expect(401);
      await http()
        .post('/api/v1/auth/2fa/disable')
        .set(headers)
        .send({ password: PASSWORD, code: '000000' })
        .expect(400);
      await clearReplay(ids.dev2!);
      await http()
        .post('/api/v1/auth/2fa/disable')
        .set(headers)
        .send({ password: PASSWORD, code: code(secret) })
        .expect(200);
      // Password alone signs in again.
      expect(parseSetCookies(await login('dev2').expect(200)).hey_session).toBeDefined();
    });

    it('lets an admin reset 2FA for someone who lost their phone, and audits it', async () => {
      await enable(await signedIn('eve'));
      const admin = await signedIn('admin');
      const developer = await signedIn('fay');
      await http().post(`/api/v1/users/${ids.eve}/2fa/reset`).set(developer).expect(403);
      await http().post(`/api/v1/users/${ids.eve}/2fa/reset`).set(admin).expect(200);
      expect(parseSetCookies(await login('eve').expect(200)).hey_session).toBeDefined();
      const audit = await prisma.auditLog.findFirst({
        where: { action: 'user.2fa.reset', resourceId: ids.eve },
      });
      expect(audit?.actorUserId).toBe(ids.admin);
    });

    it('does not let an admin reset 2FA for a user in another organization', async () => {
      const otherOrg = await prisma.organization.create({
        data: { name: `2FA other ${suffix}`, slug: `tfa-o-${suffix}` },
      });
      const outsider = await prisma.user.create({
        data: { organizationId: otherOrg.id, name: 'Out', email: email('out'), status: 'ACTIVE' },
      });
      const admin = await signedIn('admin');
      await http().post(`/api/v1/users/${outsider.id}/2fa/reset`).set(admin).expect(404);
    });
  });
});
