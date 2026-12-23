/**
 * Projects and membership (PRD 4.3, Phase 1 block 4): create, keys, members,
 * project roles, archive/restore, and cross-project isolation.
 */
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { PasswordService } from '../src/auth/password.service';
import { PermissionsService } from '../src/permissions/permissions.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { authHeaders, createTestApp, uniqueSuffix } from './helpers';

const PASSWORD = 'correct horse battery staple';
type Headers = ReturnType<typeof authHeaders>;

describe('Projects (e2e)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  const suffix = uniqueSuffix();
  const http = () => request(app.getHttpServer());
  const email = (name: string, org = 'a') => `${name}.${org}.${suffix}@e2e.test`;

  let orgId: string;
  let otherOrgId: string;
  const ids: Record<string, string> = {};
  const roleId: Record<string, string> = {};
  let superAdmin: Headers;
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
      await prisma.organization.create({ data: { name: `P ${suffix}`, slug: `p-${suffix}` } })
    ).id;
    otherOrgId = (
      await prisma.organization.create({ data: { name: `Q ${suffix}`, slug: `q-${suffix}` } })
    ).id;
    await permissions.ensureSystemRoles(orgId);
    await permissions.ensureSystemRoles(otherOrgId);
    for (const role of await prisma.role.findMany({ where: { organizationId: orgId } })) {
      roleId[role.key] = role.id;
    }

    await makeUser(orgId, 'sam', 'super_admin');
    await makeUser(orgId, 'pat', 'project_manager');
    await makeUser(orgId, 'dev', 'developer');
    await makeUser(otherOrgId, 'out', 'super_admin', 'b');

    superAdmin = await signIn('sam');
    pm = await signIn('pat');
    developer = await signIn('dev');
    outsider = await signIn('out', 'b');
  });

  afterAll(async () => {
    await app?.close();
  });

  it('lets a project manager create a project with a unique key', async () => {
    const created = await http()
      .post('/api/v1/projects')
      .set(pm)
      .send({
        name: 'Heyjinie',
        key: 'hey',
        ownerId: ids.pat,
        managerId: ids.pat,
        startDate: '2026-01-01',
        targetEndDate: '2026-06-01',
      })
      .expect(201);
    expect(created.body.data).toMatchObject({ key: 'HEY', name: 'Heyjinie', status: 'PLANNING' });
    ids.hey = created.body.data.id;
    expect(created.body.data.members.map((m: { id: string }) => m.id)).toEqual(
      expect.arrayContaining([ids.pat]),
    );

    await http()
      .post('/api/v1/projects')
      .set(pm)
      .send({ name: 'Dup', key: 'HEY', ownerId: ids.pat, managerId: ids.pat })
      .expect(409);
    await http()
      .post('/api/v1/projects')
      .set(developer)
      .send({ name: 'Nope', key: 'NOPE', ownerId: ids.dev, managerId: ids.dev })
      .expect(403);
  });

  it('hides a private project from non-members and guessed IDs', async () => {
    await http().get(`/api/v1/projects/${ids.hey}`).set(developer).expect(404);
    await http().get('/api/v1/projects/HEY').set(developer).expect(404);
    const list = await http().get('/api/v1/projects').set(developer).expect(200);
    expect(list.body.data.map((p: { key: string }) => p.key)).not.toContain('HEY');
    await http().get(`/api/v1/projects/${ids.hey}`).set(outsider).expect(404);
    await http().get(`/api/v1/projects/${ids.hey}`).set(superAdmin).expect(200);
  });

  it('adds a member with a project-specific role and then allows access', async () => {
    await http()
      .post(`/api/v1/projects/${ids.hey}/members`)
      .set(pm)
      .send({ userId: ids.dev, roleId: roleId.developer })
      .expect(201);
    const seen = await http().get('/api/v1/projects/HEY').set(developer).expect(200);
    expect(seen.body.data.members).toHaveLength(2);
    await http()
      .patch(`/api/v1/projects/${ids.hey}`)
      .set(developer)
      .send({ name: 'Hacked' })
      .expect(403);
    await http()
      .patch(`/api/v1/projects/${ids.hey}/members/${ids.dev}`)
      .set(pm)
      .send({ roleId: roleId.viewer })
      .expect(200);
    const restricted = await http().get('/api/v1/projects/HEY').set(developer).expect(200);
    expect(restricted.body.data.permissions).not.toContain('tickets.create');
  });

  it('records activity, archives and restores', async () => {
    await http()
      .post(`/api/v1/projects/${ids.hey}/components`)
      .set(pm)
      .send({ name: 'Checkout' })
      .expect(201);
    await http()
      .post(`/api/v1/projects/${ids.hey}/milestones`)
      .set(pm)
      .send({ name: 'Beta', dueDate: '2026-03-01' })
      .expect(201);
    const activity = await http().get(`/api/v1/projects/${ids.hey}/activity`).set(pm).expect(200);
    expect(activity.body.data.map((a: { action: string }) => a.action)).toEqual(
      expect.arrayContaining([
        'project.created',
        'project.member.added',
        'project.component.created',
      ]),
    );

    const archived = await http().post(`/api/v1/projects/${ids.hey}/archive`).set(pm).expect(201);
    expect(archived.body.data.status).toBe('ARCHIVED');
    await http().patch(`/api/v1/projects/${ids.hey}`).set(pm).send({ name: 'Nope' }).expect(409);
    const restored = await http().post(`/api/v1/projects/${ids.hey}/restore`).set(pm).expect(201);
    expect(restored.body.data.status).toBe('ACTIVE');
  });
});
