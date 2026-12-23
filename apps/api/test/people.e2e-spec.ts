/**
 * Organization, people and RBAC (PRD 3, 4.2) against real PostgreSQL:
 * permission enforcement, anti-escalation, last-admin protection, tenant
 * isolation and audit.
 */
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { PasswordService } from '../src/auth/password.service';
import { MailService } from '../src/mail/mail.service';
import { PermissionsService } from '../src/permissions/permissions.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { authHeaders, createTestApp, uniqueSuffix } from './helpers';

const PASSWORD = 'correct horse battery staple';
type Headers = ReturnType<typeof authHeaders>;

describe('People and RBAC (e2e)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  const suffix = uniqueSuffix();
  const http = () => request(app.getHttpServer());
  const email = (name: string, org = 'a') => `${name}.${org}.${suffix}@e2e.test`;

  let orgId: string;
  let otherOrgId: string;
  const roleId: Record<string, string> = {};
  const ids: Record<string, string> = {};
  let superAdmin: Headers;
  let orgAdmin: Headers;
  let developer: Headers;

  async function makeUser(organizationId: string, name: string, roleKey: string | null, org = 'a') {
    const user = await prisma.user.create({
      data: {
        organizationId,
        name,
        email: email(name, org),
        status: 'ACTIVE',
        passwordHash: await app.get(PasswordService).hash(PASSWORD),
      },
    });
    if (roleKey) {
      const role = await prisma.role.findUniqueOrThrow({
        where: { organizationId_key: { organizationId, key: roleKey } },
      });
      await prisma.userRole.create({ data: { organizationId, userId: user.id, roleId: role.id } });
    }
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
      await prisma.organization.create({ data: { name: `A ${suffix}`, slug: `a-${suffix}` } })
    ).id;
    otherOrgId = (
      await prisma.organization.create({ data: { name: `B ${suffix}`, slug: `b-${suffix}` } })
    ).id;
    await permissions.ensureSystemRoles(orgId);
    await permissions.ensureSystemRoles(otherOrgId);
    for (const role of await prisma.role.findMany({ where: { organizationId: orgId } })) {
      roleId[role.key] = role.id;
    }

    await makeUser(orgId, 'sam', 'super_admin');
    await makeUser(orgId, 'olga', 'org_admin');
    await makeUser(orgId, 'dev', 'developer');
    await makeUser(orgId, 'nora', null); // No roles at all.
    await makeUser(otherOrgId, 'outsider', 'super_admin', 'b');
    ids.otherDept = (
      await prisma.department.create({ data: { organizationId: otherOrgId, name: 'Secret' } })
    ).id;
    ids.otherTeam = (
      await prisma.team.create({ data: { organizationId: otherOrgId, name: 'Secret' } })
    ).id;

    superAdmin = await signIn('sam');
    orgAdmin = await signIn('olga');
    developer = await signIn('dev');
  });

  afterAll(async () => {
    await app?.close();
  });

  describe('permission enforcement', () => {
    it('reports permissions on /auth/me for UI gating', async () => {
      const me = await http().get('/api/v1/auth/me').set(developer).expect(200);
      expect(me.body.data.permissions).toContain('users.read');
      expect(me.body.data.permissions).not.toContain('roles.manage');
      const admin = await http().get('/api/v1/auth/me').set(superAdmin).expect(200);
      expect(admin.body.data.permissions).toHaveLength(33);
    });

    it('lets a developer read the directory but not administer it', async () => {
      await http().get('/api/v1/users').set(developer).expect(200);
      await http()
        .post('/api/v1/users/invitations')
        .set(developer)
        .send({ email: email('x'), name: 'X' })
        .expect(403);
      await http().post('/api/v1/departments').set(developer).send({ name: 'Nope' }).expect(403);
      await http().patch('/api/v1/organization').set(developer).send({ name: 'Nope' }).expect(403);
      await http().get('/api/v1/permissions').set(developer).expect(403);
    });

    it('denies everything administrative to a user with no roles', async () => {
      const nora = await signIn('nora');
      await http().get('/api/v1/users').set(nora).expect(403);
      await http().get('/api/v1/teams').set(nora).expect(403);
      // Own profile stays readable.
      await http().get(`/api/v1/users/${ids.nora}`).set(nora).expect(200);
      await http().get(`/api/v1/users/${ids.dev}`).set(nora).expect(403);
    });
  });

  describe('invitations', () => {
    it('invites with the default Employee role and the link activates the account', async () => {
      const res = await http()
        .post('/api/v1/users/invitations')
        .set(orgAdmin)
        .send({ email: email('newbie'), name: 'New Bie', designation: 'Intern' })
        .expect(201);
      expect(res.body.data).toMatchObject({ status: 'INVITED', designation: 'Intern' });
      expect(res.body.data.roles.map((r: { key: string }) => r.key)).toEqual(['employee']);

      const mail = app.get(MailService).outbox.find((m) => m.to === email('newbie'));
      const token = mail?.text.match(/invite\/([A-Za-z0-9_-]+)/)?.[1];
      expect(token).toBeDefined();
      await http()
        .post('/api/v1/auth/accept-invitation')
        .send({ token, password: PASSWORD })
        .expect(200);
      await signIn('newbie');
    });

    it('rejects inviting an existing active employee', async () => {
      const res = await http()
        .post('/api/v1/users/invitations')
        .set(orgAdmin)
        .send({ email: email('dev'), name: 'Dup' })
        .expect(409);
      expect(res.body.error.code).toBe('CONFLICT');
    });

    it('re-sending an invitation invalidates the previous link', async () => {
      const send = () =>
        http()
          .post('/api/v1/users/invitations')
          .set(orgAdmin)
          .send({ email: email('twice'), name: 'Twice' })
          .expect(201);
      await send();
      const first = app
        .get(MailService)
        .outbox.filter((m) => m.to === email('twice'))
        .at(-1)!;
      await send();
      const firstToken = first.text.match(/invite\/([A-Za-z0-9_-]+)/)![1];
      await http()
        .post('/api/v1/auth/accept-invitation')
        .send({ token: firstToken, password: PASSWORD })
        .expect(400);
    });
  });

  describe('anti-escalation', () => {
    it('an org admin cannot grant Super Admin, a super admin can', async () => {
      const denied = await http()
        .post(`/api/v1/users/${ids.dev}/roles`)
        .set(orgAdmin)
        .send({ roleId: roleId.super_admin })
        .expect(403);
      expect(denied.body.error.details.length).toBeGreaterThan(0);

      await http()
        .post(`/api/v1/users/${ids.nora}/roles`)
        .set(superAdmin)
        .send({ roleId: roleId.viewer })
        .expect(201);
    });

    it('cannot invite someone straight into a more powerful role', async () => {
      await http()
        .post('/api/v1/users/invitations')
        .set(orgAdmin)
        .send({ email: email('sneaky'), name: 'Sneaky', roleIds: [roleId.super_admin] })
        .expect(403);
    });

    it('cannot create or edit roles with permissions you lack', async () => {
      await http()
        .post('/api/v1/roles')
        .set(orgAdmin)
        .send({ key: 'deleter', name: 'Deleter', permissions: ['tickets.delete'] })
        .expect(403);
      await http()
        .put(`/api/v1/roles/${roleId.viewer}/permissions`)
        .set(orgAdmin)
        .send({
          permissions: [
            'projects.read',
            'tickets.read',
            'users.read',
            'teams.read',
            'tickets.delete',
          ],
        })
        .expect(403);
    });

    it('creates a custom role within your own permissions', async () => {
      const res = await http()
        .post('/api/v1/roles')
        .set(orgAdmin)
        .send({
          key: 'hr_partner',
          name: 'HR Partner',
          permissions: ['users.read', 'users.update'],
        })
        .expect(201);
      expect(res.body.data).toMatchObject({
        key: 'hr_partner',
        isSystem: false,
        permissions: ['users.read', 'users.update'],
      });
      await http()
        .post('/api/v1/roles')
        .set(orgAdmin)
        .send({ key: 'hr_partner', name: 'Again' })
        .expect(409);
    });

    it('protects Super Admin and system role names', async () => {
      await http()
        .put(`/api/v1/roles/${roleId.super_admin}/permissions`)
        .set(superAdmin)
        .send({ permissions: [] })
        .expect(409);
      await http()
        .patch(`/api/v1/roles/${roleId.developer}`)
        .set(superAdmin)
        .send({ name: 'Coder' })
        .expect(409);
    });
  });

  describe('status and sessions', () => {
    it('keeps at least one Super Admin', async () => {
      await http()
        .patch(`/api/v1/users/${ids.sam}/status`)
        .set(superAdmin)
        .send({ status: 'DEACTIVATED' })
        .expect(409);
      const res = await http()
        .patch(`/api/v1/users/${ids.sam}/status`)
        .set(orgAdmin)
        .send({ status: 'DEACTIVATED' })
        .expect(409);
      expect(res.body.error.message).toMatch(/at least one active Super Admin/);
    });

    it('deactivation signs the user out everywhere; reactivation restores access', async () => {
      const victim = await makeUser(orgId, 'temp', 'developer');
      const session = await signIn('temp');
      await http()
        .patch(`/api/v1/users/${victim.id}/status`)
        .set(orgAdmin)
        .send({ status: 'DEACTIVATED' })
        .expect(200);
      await http().get('/api/v1/auth/me').set(session).expect(401);
      await http()
        .post('/api/v1/auth/login')
        .send({ email: email('temp'), password: PASSWORD })
        .expect(401);

      const back = await http()
        .patch(`/api/v1/users/${victim.id}/status`)
        .set(orgAdmin)
        .send({ status: 'ACTIVE' })
        .expect(200);
      expect(back.body.data.status).toBe('ACTIVE');
      await signIn('temp');
    });

    it('admins can revoke all sessions of an employee', async () => {
      await makeUser(orgId, 'roamer', 'developer');
      const laptop = await signIn('roamer');
      const phone = await signIn('roamer');
      const res = await http()
        .post(`/api/v1/users/${ids.roamer}/sessions/revoke`)
        .set(orgAdmin)
        .expect(200);
      expect(res.body.data.revoked).toBeGreaterThanOrEqual(2);
      await http().get('/api/v1/auth/me').set(laptop).expect(401);
      await http().get('/api/v1/auth/me').set(phone).expect(401);
      await http().post(`/api/v1/users/${ids.roamer}/sessions/revoke`).set(developer).expect(403);
    });
  });

  describe('tenant isolation', () => {
    it('cannot read or change people in another organization by guessing IDs', async () => {
      await http().get(`/api/v1/users/${ids.outsider}`).set(superAdmin).expect(404);
      await http()
        .patch(`/api/v1/users/${ids.outsider}`)
        .set(superAdmin)
        .send({ name: 'Hacked' })
        .expect(404);
      await http()
        .patch(`/api/v1/users/${ids.outsider}/status`)
        .set(superAdmin)
        .send({ status: 'DEACTIVATED' })
        .expect(404);
      await http().get(`/api/v1/teams/${ids.otherTeam}`).set(superAdmin).expect(404);
      const list = await http().get('/api/v1/users?pageSize=100').set(superAdmin).expect(200);
      expect(list.body.data.map((u: { id: string }) => u.id)).not.toContain(ids.outsider);
    });

    it('rejects references to another organization in request bodies', async () => {
      const dept = await http()
        .patch(`/api/v1/users/${ids.dev}`)
        .set(orgAdmin)
        .send({ departmentId: ids.otherDept })
        .expect(400);
      expect(dept.body.error.details[0].path).toBe('departmentId');
      await http()
        .patch(`/api/v1/users/${ids.dev}`)
        .set(orgAdmin)
        .send({ managerId: ids.outsider })
        .expect(400);
      const team = await http()
        .post('/api/v1/teams')
        .set(orgAdmin)
        .send({ name: `T ${suffix}` })
        .expect(201);
      await http()
        .post(`/api/v1/teams/${team.body.data.id}/members`)
        .set(orgAdmin)
        .send({ userId: ids.outsider })
        .expect(400);
      await http()
        .post(`/api/v1/users/${ids.dev}/roles`)
        .set(superAdmin)
        .send({
          roleId: (await prisma.role.findFirstOrThrow({ where: { organizationId: otherOrgId } }))
            .id,
        })
        .expect(400);
    });
  });

  describe('directory', () => {
    it('filters, searches and paginates', async () => {
      const page = await http()
        .get('/api/v1/users?pageSize=2&page=1&sort=name:asc')
        .set(developer)
        .expect(200);
      expect(page.body.data).toHaveLength(2);
      expect(page.body.meta.pagination).toMatchObject({ page: 1, pageSize: 2 });
      expect(page.body.meta.pagination.totalItems).toBeGreaterThan(2);

      const search = await http().get(`/api/v1/users?q=olga`).set(developer).expect(200);
      expect(search.body.data.map((u: { name: string }) => u.name)).toEqual(['olga']);

      const byRole = await http()
        .get(`/api/v1/users?roleId=${roleId.super_admin}`)
        .set(developer)
        .expect(200);
      expect(byRole.body.data.map((u: { name: string }) => u.name)).toEqual(['sam']);

      await http().get('/api/v1/users?sort=passwordHash:asc').set(developer).expect(400);
      const body = JSON.stringify(page.body);
      expect(body).not.toMatch(/passwordHash|tokenHash/);
    });

    it('edits a profile and prevents reporting loops', async () => {
      const res = await http()
        .patch(`/api/v1/users/${ids.dev}`)
        .set(orgAdmin)
        .send({
          managerId: ids.olga,
          designation: 'Senior Engineer',
          workingDays: [5, 1, 3],
          workDayStart: '08:00',
          workDayEnd: '16:00',
          skills: ['TypeScript'],
        })
        .expect(200);
      expect(res.body.data).toMatchObject({
        designation: 'Senior Engineer',
        workingDays: [1, 3, 5],
        manager: { id: ids.olga },
      });
      await http()
        .patch(`/api/v1/users/${ids.olga}`)
        .set(orgAdmin)
        .send({ managerId: ids.dev })
        .expect(400);
      await http()
        .patch(`/api/v1/users/${ids.dev}`)
        .set(orgAdmin)
        .send({ managerId: ids.dev })
        .expect(400);
      await http()
        .patch(`/api/v1/users/${ids.dev}`)
        .set(orgAdmin)
        .send({ workDayStart: '17:00' })
        .expect(400);
    });
  });

  describe('departments and teams', () => {
    it('creates departments, rejects duplicate names, keeps members when deactivated', async () => {
      const created = await http()
        .post('/api/v1/departments')
        .set(orgAdmin)
        .send({ name: 'Research', headUserId: ids.olga })
        .expect(201);
      await http().post('/api/v1/departments').set(orgAdmin).send({ name: 'research' }).expect(409);
      const deptId = created.body.data.id as string;
      await http()
        .patch(`/api/v1/users/${ids.dev}`)
        .set(orgAdmin)
        .send({ departmentId: deptId })
        .expect(200);

      const off = await http()
        .patch(`/api/v1/departments/${deptId}`)
        .set(orgAdmin)
        .send({ isActive: false })
        .expect(200);
      expect(off.body.data.isActive).toBe(false);
      const dev = await prisma.user.findUniqueOrThrow({ where: { id: ids.dev } });
      expect(dev.departmentId).toBe(deptId);

      const active = await http().get('/api/v1/departments').set(developer).expect(200);
      expect(active.body.data.map((d: { id: string }) => d.id)).not.toContain(deptId);
      const all = await http()
        .get('/api/v1/departments?includeInactive=true')
        .set(developer)
        .expect(200);
      expect(all.body.data.map((d: { id: string }) => d.id)).toContain(deptId);
    });

    it('manages teams, leads and multi-team membership', async () => {
      const team = await http()
        .post('/api/v1/teams')
        .set(orgAdmin)
        .send({ name: `Platform ${suffix}`, leadUserId: ids.olga, capacityMinutesPerWeek: 9600 })
        .expect(201);
      const teamId = team.body.data.id as string;
      expect(team.body.data.members.map((m: { id: string }) => m.id)).toEqual([ids.olga]);

      const other = await http()
        .post('/api/v1/teams')
        .set(orgAdmin)
        .send({ name: `Mobile ${suffix}` })
        .expect(201);
      await http()
        .post(`/api/v1/teams/${teamId}/members`)
        .set(orgAdmin)
        .send({ userId: ids.dev, teamRole: 'Backend' })
        .expect(201);
      await http()
        .post(`/api/v1/teams/${other.body.data.id}/members`)
        .set(orgAdmin)
        .send({ userId: ids.dev })
        .expect(201);
      const profile = await http().get(`/api/v1/users/${ids.dev}`).set(developer).expect(200);
      expect(profile.body.data.teams).toHaveLength(2);

      await http().delete(`/api/v1/teams/${teamId}/members/${ids.olga}`).set(orgAdmin).expect(409);
      const after = await http()
        .delete(`/api/v1/teams/${teamId}/members/${ids.dev}`)
        .set(orgAdmin)
        .expect(200);
      expect(after.body.data.memberCount).toBe(1);
      await http()
        .post('/api/v1/teams')
        .set(orgAdmin)
        .send({ name: 'x', capacityMinutesPerWeek: 1.5 })
        .expect(400);
    });
  });

  describe('organization settings', () => {
    it('validates and saves settings', async () => {
      await http()
        .patch('/api/v1/organization')
        .set(orgAdmin)
        .send({ workDayStart: '19:00' })
        .expect(400);
      const res = await http()
        .patch('/api/v1/organization')
        .set(orgAdmin)
        .send({ timezone: 'Europe/London', workingDays: [1, 2, 3, 4], dateFormat: 'YYYY-MM-DD' })
        .expect(200);
      expect(res.body.data).toMatchObject({ timezone: 'Europe/London', workingDays: [1, 2, 3, 4] });
      await http()
        .patch('/api/v1/organization')
        .set(orgAdmin)
        .send({ timezone: 'Mars/Base' })
        .expect(400);
    });
  });

  it('audits administrative actions', async () => {
    const actions = (
      await prisma.auditLog.findMany({ where: { organizationId: orgId }, select: { action: true } })
    ).map((a) => a.action);
    expect(actions).toEqual(
      expect.arrayContaining([
        'user.invited',
        'user.invitation.resent',
        'user.deactivated',
        'user.reactivated',
        'user.sessions.revoked',
        'user.role.assigned',
        'user.updated',
        'role.created',
        'department.created',
        'department.deactivated',
        'team.created',
        'team.member.added',
        'team.member.removed',
        'organization.updated',
      ]),
    );
  });
});
