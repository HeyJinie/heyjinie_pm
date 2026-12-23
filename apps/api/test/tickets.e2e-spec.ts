/**
 * Workflows and tickets (PRD 4.4, Phase 1 block 5): numbering, transitions,
 * comments, and cross-project isolation.
 */
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { PasswordService } from '../src/auth/password.service';
import { PermissionsService } from '../src/permissions/permissions.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { authHeaders, createTestApp, uniqueSuffix } from './helpers';

const PASSWORD = 'correct horse battery staple';
type Headers = ReturnType<typeof authHeaders>;

describe('Tickets (e2e)', () => {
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
  let qa: Headers;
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
      await prisma.organization.create({ data: { name: `T ${suffix}`, slug: `t-${suffix}` } })
    ).id;
    const otherOrgId = (
      await prisma.organization.create({ data: { name: `U ${suffix}`, slug: `u-${suffix}` } })
    ).id;
    await permissions.ensureSystemRoles(orgId);
    await permissions.ensureSystemRoles(otherOrgId);
    for (const role of await prisma.role.findMany({ where: { organizationId: orgId } })) {
      roleId[role.key] = role.id;
    }

    await makeUser(orgId, 'pat', 'project_manager');
    await makeUser(orgId, 'dev', 'developer');
    await makeUser(orgId, 'qa', 'qa_engineer');
    await makeUser(otherOrgId, 'out', 'super_admin', 'b');

    pm = await signIn('pat');
    developer = await signIn('dev');
    qa = await signIn('qa');
    outsider = await signIn('out', 'b');

    const project = await http()
      .post('/api/v1/projects')
      .set(pm)
      .send({ name: 'Tickets', key: 'TKT', ownerId: ids.pat, managerId: ids.pat })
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
      .send({ userId: ids.qa, roleId: roleId.qa_engineer })
      .expect(201);
  });

  afterAll(async () => {
    await app?.close();
  });

  it('copies the default workflow onto a new project', async () => {
    const workflow = await http().get('/api/v1/projects/TKT/workflow').set(pm).expect(200);
    expect(workflow.body.data.statuses.map((s: { key: string }) => s.key)).toEqual(
      expect.arrayContaining(['backlog', 'todo', 'in_progress', 'qa_testing', 'done']),
    );
    expect(workflow.body.data.statuses.find((s: { isInitial: boolean }) => s.isInitial).key).toBe(
      'backlog',
    );
  });

  it('allocates unique ticket keys and hides tickets from outsiders', async () => {
    const first = await http()
      .post('/api/v1/projects/TKT/tickets')
      .set(pm)
      .send({ title: 'First ticket' })
      .expect(201);
    const second = await http()
      .post('/api/v1/projects/TKT/tickets')
      .set(developer)
      .send({ title: 'Second ticket' })
      .expect(201);
    expect(first.body.data.key).toBe('TKT-101');
    expect(second.body.data.key).toBe('TKT-102');
    ids.ticket = first.body.data.id;

    await http().get('/api/v1/tickets/TKT-101').set(outsider).expect(404);
    await http().get(`/api/v1/tickets/${ids.ticket}`).set(outsider).expect(404);
    await http().get('/api/v1/tickets/TKT-101').set(developer).expect(200);
  });

  it('does not reuse a ticket number when the counter lags behind existing tickets', async () => {
    await prisma.projectTicketCounter.update({
      where: { projectId: ids.project },
      data: { nextNumber: 101 },
    });
    const created = await http()
      .post('/api/v1/projects/TKT/tickets')
      .set(pm)
      .send({ title: 'Counter recovery' })
      .expect(201);
    expect(created.body.data.key).toBe('TKT-103');
  });

  it('enforces workflow transitions, required fields and QA-only acceptance', async () => {
    const workflow = await http().get('/api/v1/projects/TKT/workflow').set(pm).expect(200);
    const status = (key: string) =>
      workflow.body.data.statuses.find((item: { key: string }) => item.key === key).id as string;

    await http()
      .post('/api/v1/tickets/TKT-101/transition')
      .set(developer)
      .send({ toStatusId: status('done') })
      .expect(400);

    await http()
      .post('/api/v1/tickets/TKT-101/transition')
      .set(developer)
      .send({ toStatusId: status('todo') })
      .expect(201);
    await http()
      .post('/api/v1/tickets/TKT-101/transition')
      .set(developer)
      .send({ toStatusId: status('in_progress') })
      .expect(201);
    await http()
      .post('/api/v1/tickets/TKT-101/transition')
      .set(developer)
      .send({ toStatusId: status('blocked') })
      .expect(400);
    await http()
      .post('/api/v1/tickets/TKT-101/transition')
      .set(developer)
      .send({ toStatusId: status('blocked'), blockerReason: 'Waiting on design' })
      .expect(201);
    await http()
      .post('/api/v1/tickets/TKT-101/transition')
      .set(developer)
      .send({ toStatusId: status('in_progress') })
      .expect(201);
    await http()
      .post('/api/v1/tickets/TKT-101/transition')
      .set(developer)
      .send({ toStatusId: status('code_review') })
      .expect(201);
    await http()
      .post('/api/v1/tickets/TKT-101/transition')
      .set(developer)
      .send({ toStatusId: status('qa_testing') })
      .expect(400);
    await http()
      .patch('/api/v1/tickets/TKT-101')
      .set(developer)
      .send({ codeReviewUrl: 'https://example.test/review/1', acceptanceCriteria: 'Works' })
      .expect(200);
    await http()
      .post('/api/v1/tickets/TKT-101/transition')
      .set(developer)
      .send({ toStatusId: status('qa_testing') })
      .expect(201);
    await http()
      .post('/api/v1/tickets/TKT-101/transition')
      .set(developer)
      .send({ toStatusId: status('done') })
      .expect(403);
    const done = await http()
      .post('/api/v1/tickets/TKT-101/transition')
      .set(qa)
      .send({ toStatusId: status('done') })
      .expect(201);
    expect(done.body.data.status.key).toBe('done');

    const history = await http().get('/api/v1/tickets/TKT-101/history').set(pm).expect(200);
    expect(history.body.data.length).toBeGreaterThan(1);
  });

  it('keeps comments and rejects parent cycles', async () => {
    await http()
      .post('/api/v1/tickets/TKT-101/comments')
      .set(developer)
      .send({ body: 'Please check @qa' })
      .expect(201);
    const comments = await http().get('/api/v1/tickets/TKT-101/comments').set(pm).expect(200);
    expect(comments.body.data[0].body).toContain('Please check');

    const parent = await http()
      .post('/api/v1/projects/TKT/tickets')
      .set(pm)
      .send({ title: 'Parent' })
      .expect(201);
    const child = await http()
      .post('/api/v1/projects/TKT/tickets')
      .set(pm)
      .send({ title: 'Child', parentId: parent.body.data.id })
      .expect(201);
    await http()
      .patch(`/api/v1/tickets/${parent.body.data.id}`)
      .set(pm)
      .send({ parentId: child.body.data.id })
      .expect(400);
  });
});
