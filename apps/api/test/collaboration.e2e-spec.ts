/**
 * Phase 2–4 collaboration, time, GitHub webhook idempotency and reports.
 */
import { createHmac } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { PasswordService } from '../src/auth/password.service';
import { PermissionsService } from '../src/permissions/permissions.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { authHeaders, createTestApp, uniqueSuffix } from './helpers';

const PASSWORD = 'correct horse battery staple';
type Headers = ReturnType<typeof authHeaders>;

describe('Collaboration and later phases (e2e)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  const suffix = uniqueSuffix();
  const http = () => request(app.getHttpServer());
  const email = (name: string) => `${name}.${suffix}@e2e.test`;

  let orgId: string;
  const ids: Record<string, string> = {};
  let pm: Headers;
  let developer: Headers;
  let outsider: Headers;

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
    return user;
  }

  async function signIn(name: string): Promise<Headers> {
    const res = await http()
      .post('/api/v1/auth/login')
      .send({ email: email(name), password: PASSWORD })
      .expect(200);
    return authHeaders(res);
  }

  beforeAll(async () => {
    process.env.GITHUB_WEBHOOK_SECRET = 'e2e-github-secret';
    app = await createTestApp();
    prisma = app.get(PrismaService);
    const permissions = app.get(PermissionsService);
    await permissions.syncCatalogue();

    orgId = (
      await prisma.organization.create({ data: { name: `C ${suffix}`, slug: `c-${suffix}` } })
    ).id;
    const otherOrgId = (
      await prisma.organization.create({ data: { name: `D ${suffix}`, slug: `d-${suffix}` } })
    ).id;
    await permissions.ensureSystemRoles(orgId);
    await permissions.ensureSystemRoles(otherOrgId);
    const roles = await prisma.role.findMany({ where: { organizationId: orgId } });
    const roleId = Object.fromEntries(roles.map((role) => [role.key, role.id]));

    await makeUser(orgId, 'pat', 'project_manager');
    await makeUser(orgId, 'dev', 'developer');
    await makeUser(otherOrgId, 'out', 'super_admin');
    const adminRole = await prisma.role.findUniqueOrThrow({
      where: { organizationId_key: { organizationId: orgId, key: 'org_admin' } },
    });
    await prisma.userRole.create({
      data: { organizationId: orgId, userId: ids.pat!, roleId: adminRole.id },
    });
    pm = await signIn('pat');
    developer = await signIn('dev');
    outsider = await signIn('out');

    const project = await http()
      .post('/api/v1/projects')
      .set(pm)
      .send({ name: 'Collab', key: 'COL', ownerId: ids.pat, managerId: ids.pat })
      .expect(201);
    ids.project = project.body.data.id;
    await http()
      .post(`/api/v1/projects/${ids.project}/members`)
      .set(pm)
      .send({ userId: ids.dev, roleId: roleId.developer })
      .expect(201);
    const ticket = await http()
      .post('/api/v1/projects/COL/tickets')
      .set(pm)
      .send({ title: 'Track time', estimateMinutes: 60 })
      .expect(201);
    ids.ticket = ticket.body.data.id;
    ids.ticketKey = ticket.body.data.key;
  });

  afterAll(async () => {
    await app?.close();
  });

  it('logs time, runs a timer and hides another organization', async () => {
    await http()
      .post('/api/v1/worklogs')
      .set(developer)
      .send({
        ticketId: ids.ticket,
        startedAt: new Date().toISOString(),
        minutes: 25,
        description: 'Investigated the board',
      })
      .expect(201);
    const logs = await http()
      .get(`/api/v1/tickets/${ids.ticketKey}/worklogs`)
      .set(developer)
      .expect(200);
    expect(logs.body.data[0].minutes).toBe(25);
    await http()
      .post('/api/v1/timers/start')
      .set(developer)
      .send({ ticketId: ids.ticket })
      .expect(201);
    await http()
      .post('/api/v1/timers/start')
      .set(developer)
      .send({ ticketId: ids.ticket })
      .expect(409);
    const stopped = await http().post('/api/v1/timers/stop').set(developer).expect(201);
    expect(stopped.body.data.source).toBe('TIMER');
    await http().get(`/api/v1/tickets/${ids.ticketKey}/worklogs`).set(outsider).expect(404);
  });

  it('creates a project chat channel and persists a message', async () => {
    const channels = await http().get('/api/v1/chat/channels').set(developer).expect(200);
    expect(channels.body.data.length).toBeGreaterThan(0);
    const channelId = channels.body.data[0].id as string;
    const posted = await http()
      .post(`/api/v1/chat/channels/${channelId}/messages`)
      .set(developer)
      .send({ body: `Please look at ${ids.ticketKey}` })
      .expect(201);
    expect(posted.body.data.ticketKey).toBe(ids.ticketKey);
    await http().get(`/api/v1/chat/channels/${channelId}/messages`).set(outsider).expect(404);
    const found = await http()
      .get(`/api/v1/chat/search?q=${encodeURIComponent(ids.ticketKey!)}`)
      .set(developer)
      .expect(200);
    expect(found.body.data.length).toBeGreaterThan(0);
    const reply = await http()
      .post(`/api/v1/chat/channels/${channelId}/messages`)
      .set(developer)
      .send({ body: 'On it', parentId: posted.body.data.id })
      .expect(201);
    expect(reply.body.data.parentId).toBe(posted.body.data.id);
  });

  it('records an in-app notification after assignment', async () => {
    await http()
      .post(`/api/v1/tickets/${ids.ticketKey}/assign`)
      .set(pm)
      .send({ assigneeId: ids.dev })
      .expect(201);
    const notes = await http().get('/api/v1/notifications').set(developer).expect(200);
    expect(
      notes.body.data.some((item: { eventType: string }) => item.eventType === 'ticket.assigned'),
    ).toBe(true);
  });

  it('returns board swimlanes and a sprint-less report surface', async () => {
    const board = await http()
      .get('/api/v1/projects/COL/board?swimlane=assignee')
      .set(pm)
      .expect(200);
    expect(board.body.data.swimlane).toBe('assignee');
    expect(board.body.data.swimlanes.length).toBeGreaterThan(0);
    const timesheet = await http()
      .get(
        `/api/v1/timesheets?from=${new Date().toISOString().slice(0, 10)}&to=${new Date().toISOString().slice(0, 10)}`,
      )
      .set(developer)
      .expect(200);
    expect(timesheet.body.data.totalMinutes).toBeGreaterThan(0);
  });

  it("cannot take over another organization's GitHub installation", async () => {
    const installationId = `inst-owned-${suffix}`;
    await http()
      .post('/api/v1/integrations/github/installations')
      .set(pm)
      .send({
        installationId,
        accountLogin: 'heyjinie',
        repositories: [{ githubRepoId: '501', fullName: 'heyjinie/owned' }],
      })
      .expect(201);

    const res = await http()
      .post('/api/v1/integrations/github/installations')
      .set(outsider)
      .send({
        installationId,
        accountLogin: 'attacker',
        repositories: [{ githubRepoId: '502', fullName: 'attacker/injected' }],
      })
      .expect(409);
    expect(res.body.error.code).toBe('CONFLICT');

    const stored = await prisma.githubInstallation.findUniqueOrThrow({
      where: { installationId },
      include: { repositories: true },
    });
    expect(stored.organizationId).toBe(orgId);
    expect(stored.accountLogin).toBe('heyjinie');
    expect(stored.repositories.map((r) => r.fullName)).toEqual(['heyjinie/owned']);
  });

  it('rejects a bad GitHub signature and ignores a duplicate delivery', async () => {
    await http()
      .post('/api/v1/integrations/github/installations')
      .set(pm)
      .send({
        installationId: `inst-${suffix}`,
        accountLogin: 'heyjinie',
        repositories: [{ githubRepoId: '99', fullName: 'heyjinie/app' }],
      })
      .expect(201);

    const payload = {
      repository: { full_name: 'heyjinie/app' },
      commits: [
        {
          id: 'abc123',
          message: `Fix ${ids.ticketKey}`,
          timestamp: new Date().toISOString(),
          author: { name: 'Dev' },
        },
      ],
    };
    const raw = JSON.stringify(payload);
    await http()
      .post('/api/v1/integrations/github/webhook')
      .set('x-hub-signature-256', 'sha256=deadbeef')
      .set('x-github-delivery', `del-${suffix}`)
      .set('x-github-event', 'push')
      .send(payload)
      .expect(401);

    const signature = `sha256=${createHmac('sha256', 'e2e-github-secret').update(raw).digest('hex')}`;
    const first = await http()
      .post('/api/v1/integrations/github/webhook')
      .set('x-hub-signature-256', signature)
      .set('x-github-delivery', `del-${suffix}`)
      .set('x-github-event', 'push')
      .set('Content-Type', 'application/json')
      .send(payload)
      .expect(201);
    expect(first.body.duplicate ?? first.body.data?.duplicate).toBeFalsy();
    const second = await http()
      .post('/api/v1/integrations/github/webhook')
      .set('x-hub-signature-256', signature)
      .set('x-github-delivery', `del-${suffix}`)
      .set('x-github-event', 'push')
      .send(payload)
      .expect(201);
    expect(second.body.duplicate ?? second.body.data?.duplicate).toBe(true);
  });

  it('creates an automation rule and dry-runs it', async () => {
    const rule = await http()
      .post('/api/v1/automation/rules')
      .set(pm)
      .send({
        name: 'Notify on move',
        trigger: 'ticket.transitioned',
        conditions: [],
        actions: [{ type: 'notify', title: 'Moved', body: 'A ticket moved' }],
      })
      .expect(201);
    const tested = await http()
      .post(`/api/v1/automation/rules/${rule.body.data.id}/test`)
      .set(pm)
      .send({ dryRun: true, ticketId: ids.ticket })
      .expect(201);
    expect(tested.body.data.length).toBeGreaterThan(0);
  });

  it('refuses AI drafts when the provider is not configured', async () => {
    await http()
      .post('/api/v1/ai/drafts')
      .set(developer)
      .send({ kind: 'ticket_summary', prompt: 'Summarize', ticketId: ids.ticket })
      .expect(503);
  });

  it('returns a project report to the project manager', async () => {
    const report = await http().get('/api/v1/reports/projects/COL').set(pm).expect(200);
    expect(report.body.data.project.key).toBe('COL');
    expect(report.body.data).toHaveProperty('leadTimeHours');
    expect(report.body.data).toHaveProperty('cycleTimeHours');
    await http().get('/api/v1/reports/projects/COL').set(outsider).expect(404);
  });
});
