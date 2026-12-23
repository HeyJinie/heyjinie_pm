/**
 * Authentication acceptance tests (PRD 4.1, docs/architecture/authentication.md)
 * against real PostgreSQL and Redis. Each run uses a fresh organization.
 */
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { PasswordService } from '../src/auth/password.service';
import { generateToken } from '../src/auth/tokens';
import { MailService } from '../src/mail/mail.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { authHeaders, createTestApp, parseSetCookies, uniqueSuffix } from './helpers';

const PASSWORD = 'correct horse battery staple';
const NEW_PASSWORD = 'an entirely new passphrase 42';

describe('Auth (e2e)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let mail: MailService;
  let orgId: string;
  const suffix = uniqueSuffix();
  const email = (name: string) => `${name}.${suffix}@e2e.test`;
  const http = () => request(app.getHttpServer());

  const login = (address: string, password = PASSWORD) =>
    http().post('/api/v1/auth/login').send({ email: address, password });

  async function createUser(
    name: string,
    status: 'ACTIVE' | 'INVITED' | 'DEACTIVATED',
    withPassword = true,
  ) {
    const passwordHash = withPassword ? await app.get(PasswordService).hash(PASSWORD) : null;
    return prisma.user.create({
      data: { organizationId: orgId, name, email: email(name), status, passwordHash },
    });
  }

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    mail = app.get(MailService);
    const org = await prisma.organization.create({
      data: { name: `E2E ${suffix}`, slug: `e2e-${suffix}` },
    });
    orgId = org.id;
    await createUser('alice', 'ACTIVE');
    await createUser('dora', 'DEACTIVATED');
  });

  afterAll(async () => {
    await app?.close();
  });

  describe('protected routes', () => {
    it('reject requests without a session', async () => {
      const res = await http().get('/api/v1/auth/me').expect(401);
      expect(res.body.error.code).toBe('UNAUTHENTICATED');
    });

    it('reject a forged session token and clear the cookie', async () => {
      const res = await http()
        .get('/api/v1/auth/me')
        .set('Cookie', `hey_session=${generateToken().token}`)
        .expect(401);
      expect(parseSetCookies(res).hey_session?.attrs).toMatch(/Expires=Thu, 01 Jan 1970/);
    });
  });

  describe('login', () => {
    it('signs in, sets hardened cookies and returns the user', async () => {
      const res = await login(email('alice')).expect(200);
      expect(res.body.data.user).toMatchObject({ email: email('alice'), name: 'alice' });
      expect(res.body.data.user.organization.id).toBe(orgId);
      expect(JSON.stringify(res.body)).not.toMatch(/passwordHash|tokenHash/);

      const cookies = parseSetCookies(res);
      expect(cookies.hey_session?.attrs).toMatch(/HttpOnly/);
      expect(cookies.hey_session?.attrs).toMatch(/SameSite=Lax/);
      expect(cookies.hey_csrf?.attrs).not.toMatch(/HttpOnly/);

      const me = await http().get('/api/v1/auth/me').set(authHeaders(res)).expect(200);
      expect(me.body.data.email).toBe(email('alice'));
    });

    it('normalizes email case and whitespace', async () => {
      await login(`  ${email('alice').toUpperCase()} `).expect(200);
    });

    it('stores only a hash of the session token', async () => {
      const res = await login(email('alice')).expect(200);
      const token = parseSetCookies(res).hey_session!.value;
      const stored = await prisma.userSession.findFirst({ where: { tokenHash: token } });
      expect(stored).toBeNull();
    });

    it.each([
      ['a wrong password', () => login(email('alice'), 'not the password at all')],
      ['an unknown email', () => login(email('nobody'))],
      ['a deactivated user', () => login(email('dora'))],
    ])('gives the same generic error for %s', async (_label, attempt) => {
      const res = await attempt().expect(401);
      expect(res.body.error).toMatchObject({
        code: 'UNAUTHENTICATED',
        message: 'The email or password is incorrect.',
      });
    });

    it('rejects an invited user who has not set a password', async () => {
      await createUser('ivan', 'INVITED', false);
      await login(email('ivan')).expect(401);
    });

    it('validates input', async () => {
      const res = await http()
        .post('/api/v1/auth/login')
        .send({ email: 'not-an-email', password: '' })
        .expect(400);
      expect(res.body.error.details.map((d: { path: string }) => d.path).sort()).toEqual([
        'email',
        'password',
      ]);
    });

    it('backs off after repeated failures for one account', async () => {
      await createUser('bob', 'ACTIVE');
      for (let i = 0; i < 5; i += 1) await login(email('bob'), 'wrong password').expect(401);
      const res = await login(email('bob')).expect(429); // Even the right password waits.
      expect(res.body.error.code).toBe('RATE_LIMITED');
    });

    it('lists every account and signs in an active user without a password', async () => {
      const active = await createUser('quick', 'ACTIVE');
      await createUser('pending', 'INVITED', false);
      const list = await http().get('/api/v1/auth/quick-login-users').expect(200);
      expect(list.body.data.map((row: { email: string }) => row.email)).toEqual(
        expect.arrayContaining([active.email, email('pending')]),
      );
      const signedIn = await http()
        .post('/api/v1/auth/quick-login')
        .send({ email: active.email })
        .expect(200);
      expect(signedIn.body.data.user.email).toBe(active.email);
      await http().get('/api/v1/auth/me').set(authHeaders(signedIn)).expect(200);
      await http()
        .post('/api/v1/auth/quick-login')
        .send({ email: email('pending') })
        .expect(401);
    });

    it('writes audit entries without secrets', async () => {
      const entries = await prisma.auditLog.findMany({
        where: { organizationId: orgId, action: { startsWith: 'auth.login' } },
      });
      expect(entries.map((e) => e.action)).toEqual(
        expect.arrayContaining(['auth.login.succeeded', 'auth.login.failed']),
      );
      expect(JSON.stringify(entries)).not.toContain(PASSWORD);
      expect(entries.every((e) => e.requestId)).toBe(true);
    });
  });

  describe('logout and sessions', () => {
    it('requires the CSRF token for state-changing requests', async () => {
      const res = await login(email('alice')).expect(200);
      const { Cookie } = authHeaders(res);
      const denied = await http().post('/api/v1/auth/logout').set('Cookie', Cookie).expect(403);
      expect(denied.body.error.code).toBe('FORBIDDEN');
      await http()
        .post('/api/v1/auth/logout')
        .set({ Cookie, 'X-CSRF-Token': 'forged-token-value' })
        .expect(403);
    });

    it('rejects a CSRF token issued for a different session', async () => {
      const a = authHeaders(await login(email('alice')).expect(200));
      const b = authHeaders(await login(email('alice')).expect(200));
      await http()
        .post('/api/v1/auth/logout')
        .set({ Cookie: a.Cookie, 'X-CSRF-Token': b['X-CSRF-Token'] })
        .expect(403);
    });

    it('logout revokes the session immediately', async () => {
      const headers = authHeaders(await login(email('alice')).expect(200));
      await http().post('/api/v1/auth/logout').set(headers).expect(204);
      await http().get('/api/v1/auth/me').set(headers).expect(401);
    });

    it('lists devices and revokes another session', async () => {
      const phone = authHeaders(
        await login(email('alice')).set('User-Agent', 'E2E Phone').expect(200),
      );
      const laptop = authHeaders(await login(email('alice')).expect(200));

      const list = await http().get('/api/v1/auth/sessions').set(laptop).expect(200);
      const phoneSession = (
        list.body.data as { id: string; userAgent: string; current: boolean }[]
      ).find((s) => s.userAgent === 'E2E Phone');
      expect(phoneSession?.current).toBe(false);
      expect(list.body.data.filter((s: { current: boolean }) => s.current)).toHaveLength(1);

      await http().delete(`/api/v1/auth/sessions/${phoneSession!.id}`).set(laptop).expect(204);
      await http().get('/api/v1/auth/me').set(phone).expect(401);
      await http().get('/api/v1/auth/me').set(laptop).expect(200);
    });

    it("cannot revoke another user's session", async () => {
      await createUser('carol', 'ACTIVE');
      const carol = await login(email('carol')).expect(200);
      const carolSession = await prisma.userSession.findFirstOrThrow({
        where: { user: { email: email('carol') }, revokedAt: null },
      });
      const alice = authHeaders(await login(email('alice')).expect(200));
      await http().delete(`/api/v1/auth/sessions/${carolSession.id}`).set(alice).expect(404);
      await http().get('/api/v1/auth/me').set(authHeaders(carol)).expect(200);
    });

    it('stops accepting sessions of a deactivated user', async () => {
      const erin = await createUser('erin', 'ACTIVE');
      const headers = authHeaders(await login(email('erin')).expect(200));
      await prisma.user.update({ where: { id: erin.id }, data: { status: 'DEACTIVATED' } });
      await http().get('/api/v1/auth/me').set(headers).expect(401);
    });
  });

  describe('password reset', () => {
    const tokenFromLastMail = (to: string) => {
      const message = [...mail.outbox].reverse().find((m) => m.to === to);
      const match = message?.text.match(/token=([A-Za-z0-9_-]+)/);
      return match?.[1];
    };

    it('answers 202 for unknown emails without sending mail', async () => {
      const before = mail.outbox.length;
      await http()
        .post('/api/v1/auth/forgot-password')
        .send({ email: email('ghost') })
        .expect(202);
      expect(mail.outbox.length).toBe(before);
    });

    it('resets the password, revokes sessions, and the link works once', async () => {
      await createUser('frank', 'ACTIVE');
      const oldSession = authHeaders(await login(email('frank')).expect(200));

      await http()
        .post('/api/v1/auth/forgot-password')
        .send({ email: email('frank') })
        .expect(202);
      const token = tokenFromLastMail(email('frank'));
      expect(token).toBeDefined();

      await http()
        .post('/api/v1/auth/reset-password')
        .send({ token, password: NEW_PASSWORD })
        .expect(204);

      await http().get('/api/v1/auth/me').set(oldSession).expect(401);
      await login(email('frank')).expect(401);
      await login(email('frank'), NEW_PASSWORD).expect(200);

      const reuse = await http()
        .post('/api/v1/auth/reset-password')
        .send({ token, password: 'yet another passphrase 99' })
        .expect(400);
      expect(reuse.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('invalidates older links when a new one is requested', async () => {
      await createUser('gina', 'ACTIVE');
      await http()
        .post('/api/v1/auth/forgot-password')
        .send({ email: email('gina') });
      const first = tokenFromLastMail(email('gina'));
      await http()
        .post('/api/v1/auth/forgot-password')
        .send({ email: email('gina') });
      const second = tokenFromLastMail(email('gina'));
      expect(second).not.toBe(first);
      await http()
        .post('/api/v1/auth/reset-password')
        .send({ token: first, password: NEW_PASSWORD })
        .expect(400);
      await http()
        .post('/api/v1/auth/reset-password')
        .send({ token: second, password: NEW_PASSWORD })
        .expect(204);
    });

    it('rejects expired tokens and weak passwords', async () => {
      const hank = await createUser('hank', 'ACTIVE');
      const { token, tokenHash } = generateToken();
      await prisma.passwordResetToken.create({
        data: {
          organizationId: orgId,
          userId: hank.id,
          tokenHash,
          expiresAt: new Date(Date.now() - 1000),
        },
      });
      await http()
        .post('/api/v1/auth/reset-password')
        .send({ token, password: NEW_PASSWORD })
        .expect(400);
      const weak = await http()
        .post('/api/v1/auth/reset-password')
        .send({ token, password: 'short' })
        .expect(400);
      expect(weak.body.error.details[0].path).toBe('password');
    });
  });

  describe('invitations', () => {
    async function invite(name: string, expiresAt = new Date(Date.now() + 86_400_000)) {
      const user = await createUser(name, 'INVITED', false);
      const { token, tokenHash } = generateToken();
      await prisma.userInvitation.create({
        data: { organizationId: orgId, userId: user.id, tokenHash, expiresAt },
      });
      return { user, token };
    }

    it('activates the account, signs in, and cannot be reused', async () => {
      const { user, token } = await invite('iris');
      const res = await http()
        .post('/api/v1/auth/accept-invitation')
        .send({ token, name: 'Iris Example', password: PASSWORD })
        .expect(200);
      expect(res.body.data.user.name).toBe('Iris Example');
      await http().get('/api/v1/auth/me').set(authHeaders(res)).expect(200);

      const stored = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
      expect(stored.status).toBe('ACTIVE');

      await http()
        .post('/api/v1/auth/accept-invitation')
        .send({ token, password: PASSWORD })
        .expect(400);
      await login(email('iris')).expect(200);
    });

    it('rejects expired invitations', async () => {
      const { token } = await invite('jack', new Date(Date.now() - 1000));
      await http()
        .post('/api/v1/auth/accept-invitation')
        .send({ token, password: PASSWORD })
        .expect(400);
    });
  });
});
