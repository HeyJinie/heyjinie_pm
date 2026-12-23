/**
 * Backlog and sprints (PRD 4.5, Phase 2 block 1).
 */
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { PasswordService } from '../src/auth/password.service';
import { PermissionsService } from '../src/permissions/permissions.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { authHeaders, createTestApp, uniqueSuffix } from './helpers';

const PASSWORD = 'correct horse battery staple';
type Headers = ReturnType<typeof authHeaders>;

describe('Backlog and sprints (e2e)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  const suffix = uniqueSuffix();
  const http = () => request(app.getHttpServer());
  const email = (name: string, org = 'a') => `${name}.${org}.${suffix}@e2e.test`;

  let orgId: string;
  const ids: Record<string, string> = {};
  const roleId: Record<string, string> = {};
  let pm: Headers;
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
      await prisma.organization.create({ data: { name: `S ${suffix}`, slug: `s-${suffix}` } })
    ).id;
    const otherOrgId = (
      await prisma.organization.create({ data: { name: `R ${suffix}`, slug: `r-${suffix}` } })
    ).id;
    await permissions.ensureSystemRoles(orgId);
    await permissions.ensureSystemRoles(otherOrgId);
    for (const role of await prisma.role.findMany({ where: { organizationId: orgId } })) {
      roleId[role.key] = role.id;
    }

    await makeUser(orgId, 'pat', 'project_manager');
    await makeUser(orgId, 'dev', 'developer');
    await makeUser(otherOrgId, 'out', 'super_admin', 'b');
    pm = await signIn('pat');
    developer = await signIn('dev');
    outsider = await signIn('out', 'b');

    const project = await http()
      .post('/api/v1/projects')
      .set(pm)
      .send({ name: 'Scrum', key: 'SCR', ownerId: ids.pat, managerId: ids.pat })
      .expect(201);
    ids.project = project.body.data.id;
    await http()
      .post(`/api/v1/projects/${ids.project}/members`)
      .set(pm)
      .send({ userId: ids.dev, roleId: roleId.developer })
      .expect(201);

    const first = await http()
      .post('/api/v1/projects/SCR/tickets')
      .set(pm)
      .send({ title: 'Rank me first', storyPoints: 3, estimateMinutes: 120 })
      .expect(201);
    const second = await http()
      .post('/api/v1/projects/SCR/tickets')
      .set(pm)
      .send({ title: 'Rank me second', storyPoints: 5, estimateMinutes: 180 })
      .expect(201);
    ids.first = first.body.data.id;
    ids.second = second.body.data.id;
  });

  afterAll(async () => {
    await app?.close();
  });

  it('returns board columns with tickets and hides the board from outsiders', async () => {
    const board = await http().get('/api/v1/projects/SCR/board').set(pm).expect(200);
    expect(board.body.data.project.key).toBe('SCR');
    expect(board.body.data.columns.length).toBeGreaterThan(2);
    const keys = board.body.data.columns.flatMap((column: { tickets: { key: string }[] }) =>
      column.tickets.map((ticket) => ticket.key),
    );
    expect(keys.sort()).toEqual(['SCR-101', 'SCR-102']);
    await http().get('/api/v1/projects/SCR/board').set(outsider).expect(404);
  });

  it('lists ranked backlog tickets and hides them from outsiders', async () => {
    const backlog = await http().get('/api/v1/projects/SCR/backlog').set(pm).expect(200);
    expect(backlog.body.data.map((row: { key: string }) => row.key)).toEqual([
      'SCR-101',
      'SCR-102',
    ]);
    await http().get('/api/v1/projects/SCR/backlog').set(outsider).expect(404);
  });

  it('lets a project manager reorder the backlog and blocks a developer', async () => {
    await http()
      .post('/api/v1/projects/SCR/backlog/reorder')
      .set(developer)
      .send({ ticketIds: [ids.second, ids.first] })
      .expect(403);
    const reordered = await http()
      .post('/api/v1/projects/SCR/backlog/reorder')
      .set(pm)
      .send({ ticketIds: [ids.second, ids.first] })
      .expect(201);
    expect(reordered.body.data.map((row: { key: string }) => row.key)).toEqual([
      'SCR-102',
      'SCR-101',
    ]);
  });

  it('runs the sprint lifecycle and keeps a ticket out of two open sprints', async () => {
    const sprint = await http()
      .post('/api/v1/projects/SCR/sprints')
      .set(pm)
      .send({
        name: 'Sprint A',
        goal: 'Finish ranking',
        startDate: '2026-12-21',
        endDate: '2027-01-01',
      })
      .expect(201);
    ids.sprint = sprint.body.data.id;
    expect(sprint.body.data.capacity.workingDayCount).toBe(10);
    expect(sprint.body.data.capacity.assumptions.length).toBeGreaterThan(0);

    await http()
      .post(`/api/v1/sprints/${ids.sprint}/tickets`)
      .set(pm)
      .send({ ticketIds: [ids.first] })
      .expect(201);

    const other = await http()
      .post('/api/v1/projects/SCR/sprints')
      .set(pm)
      .send({ name: 'Sprint B', startDate: '2027-01-04', endDate: '2027-01-15' })
      .expect(201);
    ids.next = other.body.data.id;
    await http()
      .post(`/api/v1/sprints/${ids.next}/tickets`)
      .set(pm)
      .send({ ticketIds: [ids.first] })
      .expect(409);

    const started = await http().post(`/api/v1/sprints/${ids.sprint}/start`).set(pm).expect(201);
    expect(started.body.data.status).toBe('ACTIVE');
    expect(started.body.data.committedPoints).toBe('3');

    await http()
      .post(`/api/v1/sprints/${ids.sprint}/tickets`)
      .set(pm)
      .send({ ticketIds: [ids.second] })
      .expect(201);
    const afterScope = await http().get(`/api/v1/sprints/${ids.sprint}`).set(pm).expect(200);
    expect(
      afterScope.body.data.scopeEvents.some((event: { type: string }) => event.type === 'ADDED'),
    ).toBe(true);

    const completed = await http()
      .post(`/api/v1/sprints/${ids.sprint}/complete`)
      .set(pm)
      .send({ incompleteAction: 'next_sprint', nextSprintId: ids.next })
      .expect(201);
    expect(completed.body.data.status).toBe('COMPLETED');
    expect(completed.body.data.metrics.incompleteTicketCount).toBe(2);
    expect(completed.body.data.summary).toContain('Sprint A finished');
    const report = await http().get(`/api/v1/sprints/${ids.sprint}/report`).set(pm).expect(200);
    expect(report.body.data.burndown.length).toBeGreaterThan(0);
    expect(report.body.data.burnup.length).toBe(report.body.data.burndown.length);
    expect(report.body.data.carryoverCount).toBeGreaterThanOrEqual(0);

    const next = await http().get(`/api/v1/sprints/${ids.next}`).set(pm).expect(200);
    expect(next.body.data.tickets.map((row: { key: string }) => row.key).sort()).toEqual([
      'SCR-101',
      'SCR-102',
    ]);
    await http().get(`/api/v1/sprints/${ids.sprint}`).set(outsider).expect(404);
  });
});
