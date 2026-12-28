/**
 * Admin-created accounts: share a temporary password, then force a change
 * on first sign-in. Invitation emails are not used for this path.
 */
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { PasswordService } from '../src/auth/password.service';
import { PermissionsService } from '../src/permissions/permissions.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { authHeaders, createTestApp, uniqueSuffix } from './helpers';

const PASSWORD = 'correct horse battery staple';
const NEW_PASSWORD = 'member chosen passphrase 99';
type Headers = ReturnType<typeof authHeaders>;

describe('Admin-created accounts (e2e)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  const suffix = uniqueSuffix();
  const http = () => request(app.getHttpServer());
  const email = (name: string) => `${name}.${suffix}@e2e.test`;

  let orgId: string;
  let admin: Headers;
  let developer: Headers;

  async function makeUser(name: string, roleKey: string) {
    const user = await prisma.user.create({
      data: {
        organizationId: orgId,
        name,
        email: email(name),
        status: 'ACTIVE',
        passwordHash: await app.get(PasswordService).hash(PASSWORD),
      },
    });
    const role = await prisma.role.findUniqueOrThrow({
      where: { organizationId_key: { organizationId: orgId, key: roleKey } },
    });
    await prisma.userRole.create({
      data: { organizationId: orgId, userId: user.id, roleId: role.id },
    });
    return user;
  }

  const signIn = (address: string, password = PASSWORD) =>
    http().post('/api/v1/auth/login').send({ email: address, password });

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    const permissions = app.get(PermissionsService);
    await permissions.syncCatalogue();
    orgId = (
      await prisma.organization.create({
        data: { name: `Accounts ${suffix}`, slug: `acc-${suffix}` },
      })
    ).id;
    await permissions.ensureSystemRoles(orgId);
    await makeUser('admin', 'org_admin');
    await makeUser('dev', 'developer');
    admin = authHeaders(await signIn(email('admin')).expect(200));
    developer = authHeaders(await signIn(email('dev')).expect(200));
  });

  afterAll(async () => {
    await app?.close();
  });

  it('lets an admin create an account and share a temporary password', async () => {
    const created = await http()
      .post('/api/v1/users')
      .set(admin)
      .send({ name: 'New Member', email: email('member'), designation: 'Engineer' })
      .expect(201);

    expect(created.body.data.user.email).toBe(email('member'));
    expect(created.body.data.user.status).toBe('ACTIVE');
    expect(created.body.data.temporaryPassword).toEqual(expect.any(String));
    expect(created.body.data.temporaryPassword.length).toBeGreaterThanOrEqual(12);

    const stored = await prisma.user.findUniqueOrThrow({
      where: { organizationId_email: { organizationId: orgId, email: email('member') } },
    });
    expect(stored.mustChangePassword).toBe(true);
    expect(stored.passwordHash).toBeTruthy();
  });

  it('blocks a developer from creating accounts', async () => {
    await http()
      .post('/api/v1/users')
      .set(developer)
      .send({ name: 'Nope', email: email('nope') })
      .expect(403);
  });

  it('asks the new member to change the temporary password before using the app', async () => {
    const created = await http()
      .post('/api/v1/users')
      .set(admin)
      .send({ name: 'First Login', email: email('first') })
      .expect(201);
    const temporaryPassword = created.body.data.temporaryPassword as string;

    const login = await signIn(email('first'), temporaryPassword).expect(200);
    expect(login.body.data.user.mustChangePassword).toBe(true);
    const member = authHeaders(login);

    const me = await http().get('/api/v1/auth/me').set(member).expect(200);
    expect(me.body.data.mustChangePassword).toBe(true);

    await http().get('/api/v1/users').set(member).expect(403);

    await http()
      .post('/api/v1/auth/change-password')
      .set(member)
      .send({ currentPassword: temporaryPassword, newPassword: NEW_PASSWORD })
      .expect(204);

    const after = await http().get('/api/v1/auth/me').set(member).expect(200);
    expect(after.body.data.mustChangePassword).toBe(false);
    await http().get('/api/v1/users').set(member).expect(200);

    await signIn(email('first'), temporaryPassword).expect(401);
    const again = await signIn(email('first'), NEW_PASSWORD).expect(200);
    expect(again.body.data.user.mustChangePassword).toBe(false);
  });

  it('lets an admin issue a new temporary password', async () => {
    const created = await http()
      .post('/api/v1/users')
      .set(admin)
      .send({ name: 'Reset Me', email: email('reset') })
      .expect(201);
    const userId = created.body.data.user.id as string;

    const reset = await http()
      .post(`/api/v1/users/${userId}/temporary-password`)
      .set(admin)
      .expect(200);
    expect(reset.body.data.temporaryPassword).toEqual(expect.any(String));
    expect(reset.body.data.temporaryPassword).not.toBe(created.body.data.temporaryPassword);

    const login = await signIn(email('reset'), reset.body.data.temporaryPassword).expect(200);
    expect(login.body.data.user.mustChangePassword).toBe(true);
  });
});
