/**
 * Admin sprint overview: how many tickets are in each sprint, who they are
 * assigned to, and the sprint timeline. Administrators only.
 */
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { PasswordService } from '../src/auth/password.service';
import { PermissionsService } from '../src/permissions/permissions.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { authHeaders, createTestApp, uniqueSuffix } from './helpers';

const PASSWORD = 'correct horse battery staple';
type Headers = ReturnType<typeof authHeaders>;

interface OverviewSprint {
  id: string;
  name: string;
  status: string;
  project: { key: string };
  startDate: string | null;
  endDate: string | null;
  totalTickets: number;
  doneTickets: number;
  unassignedTickets: number;
  assignees: { user: { id: string; name: string }; total: number; done: number }[];
}

describe('Sprint overview (e2e)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  const suffix = uniqueSuffix();
  const http = () => request(app.getHttpServer());
  const email = (name: string, org = 'a') => `${name}.${org}.${suffix}@e2e.test`;
  const ids: Record<string, string> = {};
  let orgId: string;
  let admin: Headers;
  let developer: Headers;
  let otherAdmin: Headers;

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

  async function createTicket(title: string): Promise<string> {
    const res = await http()
      .post('/api/v1/projects/OVW/tickets')
      .set(admin)
      .send({ title, type: 'TASK', priority: 'MEDIUM' })
      .expect(201);
    return (res.body as { data: { id: string } }).data.id;
  }

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    const permissions = app.get(PermissionsService);
    await permissions.syncCatalogue();
    orgId = (
      await prisma.organization.create({ data: { name: `O ${suffix}`, slug: `o-${suffix}` } })
    ).id;
    const otherOrgId = (
      await prisma.organization.create({ data: { name: `P ${suffix}`, slug: `p-${suffix}` } })
    ).id;
    await permissions.ensureSystemRoles(orgId);
    await permissions.ensureSystemRoles(otherOrgId);
    await makeUser(orgId, 'boss', 'super_admin');
    await makeUser(orgId, 'dev', 'developer');
    await makeUser(orgId, 'ann', 'employee');
    await makeUser(otherOrgId, 'other', 'super_admin', 'b');
    admin = await signIn('boss');
    developer = await signIn('dev');
    otherAdmin = await signIn('other', 'b');

    await http()
      .post('/api/v1/projects')
      .set(admin)
      .send({ name: 'Overview', key: 'OVW', ownerId: ids.boss, managerId: ids.boss })
      .expect(201);

    const one = await createTicket('Build login');
    const two = await createTicket('Build reports');
    const three = await createTicket('Write docs');
    const four = await createTicket('Not in a sprint');
    ids.four = four;

    const done = await prisma.workflowStatus.findFirstOrThrow({
      where: { organizationId: orgId, key: 'done' },
    });
    await prisma.ticket.update({ where: { id: one }, data: { assigneeId: ids.dev } });
    await prisma.ticket.update({
      where: { id: two },
      data: { assigneeId: ids.dev, statusId: done.id },
    });
    await prisma.ticket.update({ where: { id: three }, data: { assigneeId: null } });

    const sprint = await http()
      .post('/api/v1/projects/OVW/sprints')
      .set(admin)
      .send({ name: 'Sprint 1', startDate: '2027-01-04', endDate: '2027-01-15' })
      .expect(201);
    ids.sprint = (sprint.body as { data: { id: string } }).data.id;
    await http()
      .post(`/api/v1/sprints/${ids.sprint}/tickets`)
      .set(admin)
      .send({ ticketIds: [one, two, three] })
      .expect(201);
  });

  afterAll(async () => {
    await app?.close();
  });

  it('counts tickets per sprint and per assignee, with the timeline dates', async () => {
    const res = await http().get('/api/v1/reports/sprints').set(admin).expect(200);
    const body = res.body as { data: { sprints: OverviewSprint[] } };
    const sprint = body.data.sprints.find((item) => item.id === ids.sprint);
    expect(sprint).toBeDefined();
    expect(sprint).toMatchObject({
      name: 'Sprint 1',
      status: 'PLANNED',
      totalTickets: 3,
      doneTickets: 1,
      unassignedTickets: 1,
      startDate: '2027-01-04',
      endDate: '2027-01-15',
    });
    expect(sprint?.project.key).toBe('OVW');
    expect(sprint?.assignees).toHaveLength(1);
    expect(sprint?.assignees[0]).toMatchObject({ total: 2, done: 1 });
    expect(sprint?.assignees[0]?.user.id).toBe(ids.dev);
  });

  it('does not count tickets that were removed from the sprint', async () => {
    await http()
      .post(`/api/v1/sprints/${ids.sprint}/tickets`)
      .set(admin)
      .send({ ticketIds: [ids.four] })
      .expect(201);
    await http().delete(`/api/v1/sprints/${ids.sprint}/tickets/${ids.four}`).set(admin).expect(200);
    const res = await http().get('/api/v1/reports/sprints').set(admin).expect(200);
    const sprint = (res.body as { data: { sprints: OverviewSprint[] } }).data.sprints.find(
      (item) => item.id === ids.sprint,
    );
    expect(sprint?.totalTickets).toBe(3);
  });

  it('is closed to people without organization reporting', async () => {
    await http().get('/api/v1/reports/sprints').set(developer).expect(403);
    await http().get('/api/v1/reports/sprints').expect(401);
  });

  it("never shows another organization's sprints", async () => {
    const res = await http().get('/api/v1/reports/sprints').set(otherAdmin).expect(200);
    const sprints = (res.body as { data: { sprints: OverviewSprint[] } }).data.sprints;
    expect(sprints.find((item) => item.id === ids.sprint)).toBeUndefined();
  });
});
