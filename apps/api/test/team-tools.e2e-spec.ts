/**
 * Team tools: own profile and avatar (P1-09), saved filters and bulk edit
 * (P1-39), ticket templates (P1-41). Avatar tests need S3 storage (SeaweedFS
 * locally via `pnpm infra:up`; CI starts one).
 */
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { PasswordService } from '../src/auth/password.service';
import { PermissionsService } from '../src/permissions/permissions.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { authHeaders, createTestApp, uniqueSuffix } from './helpers';

const PASSWORD = 'correct horse battery staple';
type Headers = ReturnType<typeof authHeaders>;

/** A real 1×1 PNG. */
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);

describe('Team tools (e2e)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  const suffix = uniqueSuffix();
  const http = () => request(app.getHttpServer());
  const email = (name: string, org = 'a') => `${name}.${org}.${suffix}@e2e.test`;

  const ids: Record<string, string> = {};
  const roleId: Record<string, string> = {};
  let pm: Headers;
  let developer: Headers;
  let viewer: Headers;
  let outsider: Headers;

  async function makeUser(organizationId: string, name: string, roleKey: string, org = 'a') {
    const user = await prisma.user.create({
      data: {
        organizationId,
        name,
        email: email(name, org),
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

  async function signIn(name: string, org = 'a'): Promise<Headers> {
    const res = await http()
      .post('/api/v1/auth/login')
      .send({ email: email(name, org), password: PASSWORD })
      .expect(200);
    return authHeaders(res);
  }

  const createTicket = async (title: string) =>
    (await http().post('/api/v1/projects/TOOL/tickets').set(pm).send({ title }).expect(201)).body
      .data as { id: string; key: string };

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    const permissions = app.get(PermissionsService);
    await permissions.syncCatalogue();
    const orgId = (
      await prisma.organization.create({ data: { name: `T ${suffix}`, slug: `tt-${suffix}` } })
    ).id;
    const otherOrgId = (
      await prisma.organization.create({ data: { name: `O ${suffix}`, slug: `to-${suffix}` } })
    ).id;
    await permissions.ensureSystemRoles(orgId);
    await permissions.ensureSystemRoles(otherOrgId);
    for (const role of await prisma.role.findMany({ where: { organizationId: orgId } })) {
      roleId[role.key] = role.id;
    }
    await makeUser(orgId, 'pat', 'project_manager');
    await makeUser(orgId, 'dev', 'developer');
    await makeUser(orgId, 'vic', 'viewer');
    await makeUser(otherOrgId, 'out', 'super_admin', 'b');
    pm = await signIn('pat');
    developer = await signIn('dev');
    viewer = await signIn('vic');
    outsider = await signIn('out', 'b');

    const project = await http()
      .post('/api/v1/projects')
      .set(pm)
      .send({ name: 'Tools', key: 'TOOL', ownerId: ids.pat, managerId: ids.pat })
      .expect(201);
    ids.project = project.body.data.id;
    await http()
      .post(`/api/v1/projects/${ids.project}/members`)
      .set(pm)
      .send({ userId: ids.dev, roleId: roleId.developer })
      .expect(201);
    await http()
      .post(`/api/v1/projects/${ids.project}/members`)
      .set(pm)
      .send({ userId: ids.vic, roleId: roleId.viewer })
      .expect(201);
  });

  afterAll(async () => {
    await app?.close();
  });

  describe('own profile (P1-09)', () => {
    it('reads and edits personal fields only', async () => {
      const me = await http().get('/api/v1/users/me').set(developer).expect(200);
      expect(me.body.data.id).toBe(ids.dev);

      const res = await http()
        .patch('/api/v1/users/me')
        .set(developer)
        .send({
          name: 'Dev Renamed',
          timezone: 'Europe/London',
          skills: ['Go'],
          workingDays: [5, 1],
        })
        .expect(200);
      expect(res.body.data).toMatchObject({
        name: 'Dev Renamed',
        timezone: 'Europe/London',
        skills: ['Go'],
        workingDays: [1, 5],
      });
    });

    it('rejects organization fields and bad hours', async () => {
      for (const body of [
        { designation: 'CTO' },
        { departmentId: ids.project },
        { managerId: ids.pat },
        { status: 'ACTIVE' },
      ]) {
        await http().patch('/api/v1/users/me').set(developer).send(body).expect(400);
      }
      await http()
        .patch('/api/v1/users/me')
        .set(developer)
        .send({ workDayStart: '18:00', workDayEnd: '09:00' })
        .expect(400);
      await http()
        .patch('/api/v1/users/me')
        .set(developer)
        .send({ timezone: 'Mars/Base' })
        .expect(400);
    });

    it('uploads, serves and removes an avatar', async () => {
      const up = await http()
        .post('/api/v1/users/me/avatar')
        .set(developer)
        .attach('file', PNG, { filename: 'me.png', contentType: 'image/png' })
        .expect(200);
      expect(up.body.data.avatarUrl).toMatch(new RegExp(`^/api/v1/users/${ids.dev}/avatar\\?v=`));

      // A colleague in the same organization gets a short-lived signed redirect.
      const photo = await http().get(`/api/v1/users/${ids.dev}/avatar`).set(pm).expect(302);
      expect(photo.headers.location).toMatch(/X-Amz-Signature=/);
      expect(photo.headers['cache-control']).toBe('private, max-age=45');
      // Another organization cannot see it.
      await http().get(`/api/v1/users/${ids.dev}/avatar`).set(outsider).expect(404);
      // Not signed in: no photo.
      await http().get(`/api/v1/users/${ids.dev}/avatar`).expect(401);

      const removed = await http().delete('/api/v1/users/me/avatar').set(developer).expect(200);
      expect(removed.body.data.avatarUrl).toBeNull();
      await http().get(`/api/v1/users/${ids.dev}/avatar`).set(pm).expect(404);
    });

    it('rejects files that are not real images or are too large', async () => {
      const fake = await http()
        .post('/api/v1/users/me/avatar')
        .set(developer)
        .attach('file', Buffer.from('<svg onload=alert(1)>'), {
          filename: 'x.png',
          contentType: 'image/png',
        })
        .expect(400);
      expect(fake.body.error.details[0].message).toMatch(/not a valid image/);

      await http()
        .post('/api/v1/users/me/avatar')
        .set(developer)
        .attach('file', PNG, { filename: 'x.gif', contentType: 'image/gif' })
        .expect(400);

      const big = Buffer.concat([PNG, Buffer.alloc(2 * 1024 * 1024)]);
      await http()
        .post('/api/v1/users/me/avatar')
        .set(developer)
        .attach('file', big, { filename: 'big.png', contentType: 'image/png' })
        .expect(413);
    });

    it('audits profile changes', async () => {
      const actions = (
        await prisma.auditLog.findMany({
          where: { actorUserId: ids.dev },
          select: { action: true },
        })
      ).map((a) => a.action);
      expect(actions).toEqual(
        expect.arrayContaining([
          'user.profile.updated',
          'user.avatar.updated',
          'user.avatar.removed',
        ]),
      );
    });
  });

  describe('saved filters (P1-39)', () => {
    it('keeps private filters private and shares on request', async () => {
      const mine = await http()
        .post('/api/v1/projects/TOOL/saved-filters')
        .set(developer)
        .send({ name: 'My bugs', query: { type: 'BUG', assigneeId: ids.dev } })
        .expect(201);
      expect(mine.body.data).toMatchObject({ name: 'My bugs', isShared: false, mine: true });

      await http()
        .post('/api/v1/projects/TOOL/saved-filters')
        .set(developer)
        .send({ name: 'My bugs', query: {} })
        .expect(409);

      let pmView = await http().get('/api/v1/projects/TOOL/saved-filters').set(pm).expect(200);
      expect(pmView.body.data.map((f: { name: string }) => f.name)).not.toContain('My bugs');

      await http()
        .patch(`/api/v1/saved-filters/${mine.body.data.id}`)
        .set(developer)
        .send({ isShared: true })
        .expect(200);
      pmView = await http().get('/api/v1/projects/TOOL/saved-filters').set(pm).expect(200);
      const shared = pmView.body.data.find((f: { name: string }) => f.name === 'My bugs');
      expect(shared).toMatchObject({ isShared: true, mine: false, query: { type: 'BUG' } });

      // Teammates can use but not change someone else's shared filter.
      await http()
        .patch(`/api/v1/saved-filters/${mine.body.data.id}`)
        .set(pm)
        .send({ name: 'x' })
        .expect(403);
      await http().delete(`/api/v1/saved-filters/${mine.body.data.id}`).set(pm).expect(403);
      await http().delete(`/api/v1/saved-filters/${mine.body.data.id}`).set(outsider).expect(404);
      await http().delete(`/api/v1/saved-filters/${mine.body.data.id}`).set(developer).expect(204);
    });

    it('rejects unknown query keys and hides projects from outsiders', async () => {
      await http()
        .post('/api/v1/projects/TOOL/saved-filters')
        .set(developer)
        .send({ name: 'Bad', query: { page: 3 } })
        .expect(400);
      await http().get('/api/v1/projects/TOOL/saved-filters').set(outsider).expect(404);
    });
  });

  describe('bulk edit (P1-39)', () => {
    it('updates many tickets and reports each one', async () => {
      const a = await createTicket('Bulk A');
      const b = await createTicket('Bulk B');
      const res = await http()
        .post('/api/v1/projects/TOOL/tickets/bulk')
        .set(pm)
        .send({ ticketIds: [a.id, b.id], changes: { priority: 'HIGH', assigneeId: ids.dev } })
        .expect(200);
      expect(res.body.data).toMatchObject({ updated: 2, failed: 0 });
      const stored = await prisma.ticket.findMany({ where: { id: { in: [a.id, b.id] } } });
      expect(stored.every((t) => t.priority === 'HIGH' && t.assigneeId === ids.dev)).toBe(true);
      // Normal per-ticket history still applies.
      const history = await http().get(`/api/v1/tickets/${a.key}/activity`).set(pm).expect(200);
      expect(history.body.data.length).toBeGreaterThan(1);
    });

    it('applies workflow rules per ticket and reports failures', async () => {
      const ticket = await createTicket('Bulk C');
      const workflow = await http().get('/api/v1/projects/TOOL/workflow').set(pm).expect(200);
      const done = workflow.body.data.statuses.find((s: { key: string }) => s.key === 'done');
      const res = await http()
        .post('/api/v1/projects/TOOL/tickets/bulk')
        .set(pm)
        .send({ ticketIds: [ticket.id], changes: { statusId: done.id } })
        .expect(200);
      expect(res.body.data.failed).toBe(1);
      expect(res.body.data.results[0]).toMatchObject({ ok: false, key: ticket.key });
      const stored = await prisma.ticket.findUniqueOrThrow({ where: { id: ticket.id } });
      expect(stored.statusId).not.toBe(done.id);
    });

    it("never touches another project's tickets", async () => {
      const other = await http()
        .post('/api/v1/projects')
        .set(pm)
        .send({ name: 'Other', key: 'OTH', ownerId: ids.pat, managerId: ids.pat })
        .expect(201);
      const foreign = (
        await http()
          .post(`/api/v1/projects/${other.body.data.id}/tickets`)
          .set(pm)
          .send({ title: 'Not yours' })
          .expect(201)
      ).body.data;
      const res = await http()
        .post('/api/v1/projects/TOOL/tickets/bulk')
        .set(pm)
        .send({ ticketIds: [foreign.id], changes: { priority: 'LOW' } })
        .expect(200);
      expect(res.body.data.results[0]).toMatchObject({ ok: false, code: 'NOT_FOUND', key: null });
      const stored = await prisma.ticket.findUniqueOrThrow({ where: { id: foreign.id } });
      expect(stored.priority).toBe('MEDIUM');
    });

    it('requires update rights and validates input', async () => {
      const ticket = await createTicket('Bulk D');
      await http()
        .post('/api/v1/projects/TOOL/tickets/bulk')
        .set(viewer)
        .send({ ticketIds: [ticket.id], changes: { priority: 'LOW' } })
        .expect(403);
      await http()
        .post('/api/v1/projects/TOOL/tickets/bulk')
        .set(pm)
        .send({ ticketIds: [ticket.id], changes: {} })
        .expect(400);
      await http()
        .post('/api/v1/projects/TOOL/tickets/bulk')
        .set(pm)
        .send({
          ticketIds: Array.from({ length: 101 }, () => ticket.id),
          changes: { priority: 'LOW' },
        })
        .expect(400);
    });
  });

  describe('ticket templates (P1-41)', () => {
    it('lets managers create templates and members use them', async () => {
      const created = await http()
        .post('/api/v1/projects/TOOL/ticket-templates')
        .set(pm)
        .send({
          name: 'Bug report',
          type: 'BUG',
          priority: 'HIGH',
          titlePrefix: '[Bug]',
          body: '## Steps to reproduce\n\n## Expected\n\n## Actual',
          estimateMinutes: 120,
          storyPoints: 2.5,
        })
        .expect(201);
      expect(created.body.data).toMatchObject({
        name: 'Bug report',
        type: 'BUG',
        storyPoints: 2.5,
        isActive: true,
      });

      await http()
        .post('/api/v1/projects/TOOL/ticket-templates')
        .set(pm)
        .send({ name: 'Bug report' })
        .expect(409);

      const forDev = await http()
        .get('/api/v1/projects/TOOL/ticket-templates')
        .set(developer)
        .expect(200);
      expect(forDev.body.data.map((t: { name: string }) => t.name)).toContain('Bug report');

      // Deactivated templates disappear from the create form but stay for managers.
      await http()
        .patch(`/api/v1/ticket-templates/${created.body.data.id}`)
        .set(pm)
        .send({ isActive: false })
        .expect(200);
      const hidden = await http()
        .get('/api/v1/projects/TOOL/ticket-templates')
        .set(developer)
        .expect(200);
      expect(hidden.body.data).toHaveLength(0);
      const managed = await http()
        .get('/api/v1/projects/TOOL/ticket-templates')
        .set(pm)
        .expect(200);
      expect(managed.body.data).toHaveLength(1);
    });

    it('restricts management and validates labels and minutes', async () => {
      await http()
        .post('/api/v1/projects/TOOL/ticket-templates')
        .set(developer)
        .send({ name: 'Mine' })
        .expect(403);
      await http()
        .post('/api/v1/projects/TOOL/ticket-templates')
        .set(pm)
        .send({ name: 'Labels', labelIds: [ids.project] })
        .expect(400);
      await http()
        .post('/api/v1/projects/TOOL/ticket-templates')
        .set(pm)
        .send({ name: 'Float', estimateMinutes: 1.5 })
        .expect(400);
      const tpl = await http()
        .post('/api/v1/projects/TOOL/ticket-templates')
        .set(pm)
        .send({ name: 'Spike', type: 'RESEARCH' })
        .expect(201);
      await http().delete(`/api/v1/ticket-templates/${tpl.body.data.id}`).set(outsider).expect(404);
      await http()
        .delete(`/api/v1/ticket-templates/${tpl.body.data.id}`)
        .set(developer)
        .expect(403);
      await http().delete(`/api/v1/ticket-templates/${tpl.body.data.id}`).set(pm).expect(204);
    });
  });
});
