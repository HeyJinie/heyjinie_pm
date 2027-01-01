/**
 * TDD spec: a double-clicked or retried "create ticket" must not create
 * copies. The same person sending the same title to the same project within
 * 30 seconds gets the first ticket back. (On a slow connection people press
 * Create again, and 41 identical tickets appeared in the live backlog.)
 */
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { PasswordService } from '../src/auth/password.service';
import { PermissionsService } from '../src/permissions/permissions.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { authHeaders, createTestApp, uniqueSuffix } from './helpers';

const PASSWORD = 'correct horse battery staple';
type Headers = ReturnType<typeof authHeaders>;

describe('Duplicate ticket guard (e2e)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  const suffix = uniqueSuffix();
  const http = () => request(app.getHttpServer());
  const email = (name: string) => `${name}.${suffix}@e2e.test`;
  let orgId: string;
  const ids: Record<string, string> = {};
  const roleId: Record<string, string> = {};
  let pm: Headers;
  let developer: Headers;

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

  async function signIn(name: string): Promise<Headers> {
    const res = await http()
      .post('/api/v1/auth/login')
      .send({ email: email(name), password: PASSWORD })
      .expect(200);
    return authHeaders(res);
  }

  const create = (headers: Headers, body: Record<string, unknown>) =>
    http().post('/api/v1/projects/DUP/tickets').set(headers).send(body);

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    const permissions = app.get(PermissionsService);
    await permissions.syncCatalogue();
    orgId = (
      await prisma.organization.create({ data: { name: `D ${suffix}`, slug: `d-${suffix}` } })
    ).id;
    await permissions.ensureSystemRoles(orgId);
    for (const role of await prisma.role.findMany({ where: { organizationId: orgId } })) {
      roleId[role.key] = role.id;
    }
    await makeUser(orgId, 'pat', 'project_manager');
    await makeUser(orgId, 'dev', 'developer');
    pm = await signIn('pat');
    developer = await signIn('dev');
    const project = await http()
      .post('/api/v1/projects')
      .set(pm)
      .send({ name: 'Dup', key: 'DUP', ownerId: ids.pat, managerId: ids.pat })
      .expect(201);
    await http()
      .post(`/api/v1/projects/${project.body.data.id}/members`)
      .set(pm)
      .send({ userId: ids.dev, roleId: roleId.developer })
      .expect(201);
  });

  afterAll(async () => {
    await app?.close();
  });

  it('returns the same ticket when the same create is sent again within seconds', async () => {
    const first = await create(pm, { title: 'Write the January calendar' }).expect(201);
    const second = await create(pm, { title: 'Write the January calendar' }).expect(201);
    expect(second.body.data.key).toBe(first.body.data.key);
    const count = await prisma.ticket.count({
      where: { organizationId: orgId, title: 'Write the January calendar', deletedAt: null },
    });
    expect(count).toBe(1);
  });

  it('creates only one ticket when the same request arrives at the same instant', async () => {
    const responses = await Promise.all(
      Array.from({ length: 6 }, () => create(pm, { title: 'Clicked six times' })),
    );
    const keys = responses.map((res) => String((res.body as { data: { key: string } }).data.key));
    expect(new Set(keys).size).toBe(1);
    const count = await prisma.ticket.count({
      where: { organizationId: orgId, title: 'Clicked six times', deletedAt: null },
    });
    expect(count).toBe(1);
  });

  it('ignores case and surrounding spaces in the title', async () => {
    const first = await create(pm, { title: 'Fix login bug' }).expect(201);
    const second = await create(pm, { title: '  fix LOGIN bug ' }).expect(201);
    expect(second.body.data.key).toBe(first.body.data.key);
  });

  it('still creates a ticket with a different title', async () => {
    const a = await create(pm, { title: 'Distinct one' }).expect(201);
    const b = await create(pm, { title: 'Distinct two' }).expect(201);
    expect(b.body.data.key).not.toBe(a.body.data.key);
  });

  it('does not merge tickets made by different people', async () => {
    const a = await create(pm, { title: 'Same title, two authors' }).expect(201);
    const b = await create(developer, { title: 'Same title, two authors' }).expect(201);
    expect(b.body.data.key).not.toBe(a.body.data.key);
  });

  it('allows the same title again once the window has passed', async () => {
    const first = await create(pm, { title: 'Weekly report' }).expect(201);
    await prisma.ticket.update({
      where: { id: first.body.data.id },
      data: { createdAt: new Date(Date.now() - 60_000) },
    });
    const second = await create(pm, { title: 'Weekly report' }).expect(201);
    expect(second.body.data.key).not.toBe(first.body.data.key);
  });

  it('allows the same title again after the first ticket was deleted', async () => {
    const first = await create(pm, { title: 'Deleted then recreated' }).expect(201);
    await prisma.ticket.update({
      where: { id: first.body.data.id },
      data: { deletedAt: new Date() },
    });
    const second = await create(pm, { title: 'Deleted then recreated' }).expect(201);
    expect(second.body.data.key).not.toBe(first.body.data.key);
  });
});
