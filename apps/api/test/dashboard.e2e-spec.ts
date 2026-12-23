/**
 * Dashboard, My Work and audit log (PRD 5.4, Phase 1 block 6).
 */
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { PasswordService } from '../src/auth/password.service';
import { PermissionsService } from '../src/permissions/permissions.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { authHeaders, createTestApp, uniqueSuffix } from './helpers';

const PASSWORD = 'correct horse battery staple';
type Headers = ReturnType<typeof authHeaders>;

describe('Dashboard and audit (e2e)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  const suffix = uniqueSuffix();
  const http = () => request(app.getHttpServer());
  const email = (name: string, org = 'a') => `${name}.${org}.${suffix}@e2e.test`;

  let orgId: string;
  const ids: Record<string, string> = {};
  let admin: Headers;
  let developer: Headers;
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
    return user;
  }

  async function signIn(name: string, org = 'a'): Promise<Headers> {
    const res = await http()
      .post('/api/v1/auth/login')
      .send({ email: email(name, org), password: PASSWORD })
      .expect(200);
    return authHeaders(res);
  }

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    const permissions = app.get(PermissionsService);
    await permissions.syncCatalogue();

    orgId = (
      await prisma.organization.create({ data: { name: `D ${suffix}`, slug: `d-${suffix}` } })
    ).id;
    const otherOrgId = (
      await prisma.organization.create({ data: { name: `E ${suffix}`, slug: `e-${suffix}` } })
    ).id;
    await permissions.ensureSystemRoles(orgId);
    await permissions.ensureSystemRoles(otherOrgId);

    await makeUser(orgId, 'admin', 'super_admin');
    await makeUser(orgId, 'dev', 'developer');
    await makeUser(otherOrgId, 'out', 'super_admin', 'b');
    admin = await signIn('admin');
    developer = await signIn('dev');
    outsider = await signIn('out', 'b');

    const project = await http()
      .post('/api/v1/projects')
      .set(admin)
      .send({ name: 'Dash', key: 'DSH', ownerId: ids.admin, managerId: ids.admin })
      .expect(201);
    ids.project = project.body.data.id;
    await http()
      .post(`/api/v1/projects/${ids.project}/members`)
      .set(admin)
      .send({
        userId: ids.dev,
        roleId: (
          await prisma.role.findUniqueOrThrow({
            where: { organizationId_key: { organizationId: orgId, key: 'developer' } },
          })
        ).id,
      })
      .expect(201);

    const today = new Date();
    const iso = (offset: number) => {
      const value = new Date(
        Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()),
      );
      value.setUTCDate(value.getUTCDate() + offset);
      return value.toISOString().slice(0, 10);
    };

    const overdue = await http()
      .post('/api/v1/projects/DSH/tickets')
      .set(admin)
      .send({ title: 'Overdue work', assigneeId: ids.dev, dueDate: iso(-2) })
      .expect(201);
    ids.overdue = overdue.body.data.id;
    await http()
      .post('/api/v1/projects/DSH/tickets')
      .set(admin)
      .send({ title: 'Upcoming work', assigneeId: ids.dev, dueDate: iso(2) })
      .expect(201);
    await http()
      .post(`/api/v1/tickets/${ids.overdue}/watchers`)
      .set(admin)
      .send({ userId: ids.dev })
      .expect(201);
  });

  afterAll(async () => {
    await app?.close();
  });

  it('shows assigned, overdue and upcoming work on the dashboard', async () => {
    const res = await http().get('/api/v1/dashboard').set(developer).expect(200);
    expect(res.body.data.counts.assigned).toBeGreaterThanOrEqual(2);
    expect(res.body.data.counts.overdue).toBeGreaterThanOrEqual(1);
    expect(res.body.data.counts.upcoming).toBeGreaterThanOrEqual(1);
    expect(res.body.data.assigned.map((item: { title: string }) => item.title)).toEqual(
      expect.arrayContaining(['Overdue work', 'Upcoming work']),
    );
    expect(res.body.data.activeProjects.some((item: { key: string }) => item.key === 'DSH')).toBe(
      true,
    );
    expect(Array.isArray(res.body.data.sprintProgress)).toBe(true);
    expect(Array.isArray(res.body.data.teamWorkload)).toBe(true);
  });

  it('records recently viewed tickets and a personal work summary', async () => {
    const assigned = await http().get('/api/v1/my-work?tab=assigned').set(developer).expect(200);
    const ticket = assigned.body.data[0] as { key: string };
    await http().get(`/api/v1/tickets/${ticket.key}`).set(developer).expect(200);
    const home = await http().get('/api/v1/my-work/home').set(developer).expect(200);
    expect(
      home.body.data.recentlyViewed.some((item: { key: string }) => item.key === ticket.key),
    ).toBe(true);
    expect(home.body.data.worklogSummary).toEqual(
      expect.objectContaining({
        todayMinutes: expect.any(Number),
        weekMinutes: expect.any(Number),
        estimateMinutes: expect.any(Number),
      }),
    );
    expect(Array.isArray(home.body.data.calendar)).toBe(true);
  });

  it('lists My Work by assignment, reporter and watcher without leaking other orgs', async () => {
    const assigned = await http().get('/api/v1/my-work?tab=assigned').set(developer).expect(200);
    expect(assigned.body.data.map((item: { title: string }) => item.title)).toEqual(
      expect.arrayContaining(['Overdue work', 'Upcoming work']),
    );

    const watching = await http().get('/api/v1/my-work?tab=watching').set(developer).expect(200);
    expect(
      watching.body.data.some((item: { title: string }) => item.title === 'Overdue work'),
    ).toBe(true);

    const hidden = await http().get('/api/v1/my-work?tab=assigned').set(outsider).expect(200);
    expect(hidden.body.data).toEqual([]);
  });

  it('lets an auditor read the log and hides it from a developer', async () => {
    const logs = await http().get('/api/v1/audit-logs?pageSize=10').set(admin).expect(200);
    expect(logs.body.data.length).toBeGreaterThan(0);
    expect(logs.body.data[0]).toEqual(
      expect.objectContaining({ action: expect.any(String), createdAt: expect.any(String) }),
    );
    await http().get('/api/v1/audit-logs').set(developer).expect(403);

    const foreign = await http().get('/api/v1/audit-logs').set(outsider).expect(200);
    expect(
      foreign.body.data.every(
        (item: { resourceId: string | null }) => item.resourceId !== ids.project,
      ),
    ).toBe(true);
  });
});
