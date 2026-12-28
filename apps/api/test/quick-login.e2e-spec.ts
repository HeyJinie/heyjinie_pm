/**
 * TDD spec for the quick-login change (written before the implementation).
 *
 * Quick login signs people in WITHOUT a password. It must be:
 *   1. off unless QUICK_LOGIN_ENABLED=true (404 otherwise, in any environment);
 *   2. limited to the one organization named by QUICK_LOGIN_ORGANIZATION;
 *   3. only for ACTIVE users;
 *   4. audited like a normal sign-in, marked as quick login.
 * Production refusal is covered by src/config/env.spec.ts.
 */
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { PermissionsService } from '../src/permissions/permissions.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { authHeaders, createTestApp, uniqueSuffix } from './helpers';

const suffix = uniqueSuffix();
const email = (name: string) => `${name}.${suffix}@e2e.test`;
const QUICK_ENV = ['QUICK_LOGIN_ENABLED', 'QUICK_LOGIN_ORGANIZATION'] as const;

async function withEnv(values: Partial<Record<(typeof QUICK_ENV)[number], string>>) {
  for (const key of QUICK_ENV) delete process.env[key];
  Object.assign(process.env, values);
  return createTestApp();
}

describe('Quick login (e2e)', () => {
  afterAll(() => {
    for (const key of QUICK_ENV) delete process.env[key];
  });

  describe('when not switched on (the default)', () => {
    let app: NestExpressApplication;
    let activeEmail: string;
    const http = () => request(app.getHttpServer());

    beforeAll(async () => {
      // Explicitly off: the helper reloads .env, which may switch it on locally.
      app = await withEnv({ QUICK_LOGIN_ENABLED: 'false' });
      const prisma = app.get(PrismaService);
      const org = await prisma.organization.create({
        data: { name: `QL off ${suffix}`, slug: `ql-off-${suffix}` },
      });
      activeEmail = email('off-active');
      await prisma.user.create({
        data: { organizationId: org.id, name: 'Off Active', email: activeEmail, status: 'ACTIVE' },
      });
    });

    afterAll(async () => {
      await app?.close();
    });

    it('hides the account list', async () => {
      const res = await http().get('/api/v1/auth/quick-login-users').expect(404);
      expect(res.body.error.code).toBe('NOT_FOUND');
    });

    it('refuses password-less sign-in, even for an active user', async () => {
      await http().post('/api/v1/auth/quick-login').send({ email: activeEmail }).expect(404);
    });
  });

  describe('when switched on for one organization', () => {
    let app: NestExpressApplication;
    let prisma: PrismaService;
    let orgId: string;
    const http = () => request(app.getHttpServer());

    beforeAll(async () => {
      const slug = `ql-on-${suffix}`;
      app = await withEnv({ QUICK_LOGIN_ENABLED: 'true', QUICK_LOGIN_ORGANIZATION: slug });
      prisma = app.get(PrismaService);
      const permissions = app.get(PermissionsService);
      await permissions.syncCatalogue();

      orgId = (await prisma.organization.create({ data: { name: `QL on ${suffix}`, slug } })).id;
      const otherOrgId = (
        await prisma.organization.create({
          data: { name: `QL other ${suffix}`, slug: `ql-other-${suffix}` },
        })
      ).id;
      await permissions.ensureSystemRoles(orgId);

      const make = (
        organizationId: string,
        name: string,
        status: 'ACTIVE' | 'INVITED' | 'DEACTIVATED',
      ) => prisma.user.create({ data: { organizationId, name, email: email(name), status } });
      await make(orgId, 'alice', 'ACTIVE');
      await make(orgId, 'ivy', 'INVITED');
      await make(orgId, 'dan', 'DEACTIVATED');
      await make(otherOrgId, 'olly', 'ACTIVE');
    });

    afterAll(async () => {
      await app?.close();
    });

    it("lists only the chosen organization's active accounts", async () => {
      const res = await http().get('/api/v1/auth/quick-login-users').expect(200);
      const emails = (res.body.data as { email: string }[]).map((u) => u.email);
      expect(emails).toContain(email('alice'));
      expect(emails).not.toContain(email('ivy'));
      expect(emails).not.toContain(email('dan'));
      expect(emails).not.toContain(email('olly'));
      expect(JSON.stringify(res.body)).not.toMatch(/passwordHash|tokenHash/);
    });

    it('signs in an active user of that organization', async () => {
      const res = await http()
        .post('/api/v1/auth/quick-login')
        .send({ email: email('alice') })
        .expect(200);
      expect(res.body.data.user.email).toBe(email('alice'));
      await http().get('/api/v1/auth/me').set(authHeaders(res)).expect(200);
    });

    it.each([
      ['an invited user', 'ivy'],
      ['a deactivated user', 'dan'],
      ['a user from another organization', 'olly'],
      ['an unknown email', 'nobody'],
    ])('refuses %s with the same generic error', async (_label, name) => {
      const res = await http()
        .post('/api/v1/auth/quick-login')
        .send({ email: email(name) })
        .expect(401);
      expect(res.body.error.code).toBe('UNAUTHENTICATED');
    });

    it('records quick sign-ins in the audit log', async () => {
      const entries = await prisma.auditLog.findMany({
        where: { organizationId: orgId, action: 'auth.login.succeeded' },
      });
      expect(entries.length).toBeGreaterThan(0);
      expect(
        entries.some((e) => (e.metadata as { quickLogin?: boolean }).quickLogin === true),
      ).toBe(true);
    });
  });
});
