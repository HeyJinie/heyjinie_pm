/**
 * Phase 1 close-out flow (P1-47): invite → activate → sign in → create project
 * → create ticket → assign.
 */
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { PasswordService } from '../src/auth/password.service';
import { MailService } from '../src/mail/mail.service';
import { PermissionsService } from '../src/permissions/permissions.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { authHeaders, createTestApp, uniqueSuffix } from './helpers';

const PASSWORD = 'correct horse battery staple';

describe('Phase 1 flow (e2e)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  const suffix = uniqueSuffix();
  const http = () => request(app.getHttpServer());
  const email = (name: string) => `${name}.${suffix}@e2e.test`;

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    const permissions = app.get(PermissionsService);
    await permissions.syncCatalogue();
  });

  afterAll(async () => {
    await app?.close();
  });

  it('invites a person, then creates a project, ticket and assignment', async () => {
    const org = await prisma.organization.create({
      data: { name: `P ${suffix}`, slug: `p-${suffix}` },
    });
    const permissions = app.get(PermissionsService);
    await permissions.ensureSystemRoles(org.id);
    const adminRole = await prisma.role.findUniqueOrThrow({
      where: { organizationId_key: { organizationId: org.id, key: 'super_admin' } },
    });
    const admin = await prisma.user.create({
      data: {
        organizationId: org.id,
        name: 'Phase Admin',
        email: email('admin'),
        status: 'ACTIVE',
        passwordHash: await app.get(PasswordService).hash(PASSWORD),
      },
    });
    await prisma.userRole.create({
      data: { organizationId: org.id, userId: admin.id, roleId: adminRole.id },
    });
    const adminAuth = authHeaders(
      await http()
        .post('/api/v1/auth/login')
        .send({ email: email('admin'), password: PASSWORD }),
    );

    const invited = await http()
      .post('/api/v1/users/invitations')
      .set(adminAuth)
      .send({ email: email('hire'), name: 'New Hire' })
      .expect(201);
    const mail = app.get(MailService).outbox.find((item) => item.to === email('hire'));
    const token = mail?.text.match(/invite\/([A-Za-z0-9_-]+)/)?.[1];
    expect(token).toBeDefined();
    await http()
      .post('/api/v1/auth/accept-invitation')
      .send({ token, password: PASSWORD })
      .expect(200);

    const hireAuth = authHeaders(
      await http()
        .post('/api/v1/auth/login')
        .send({ email: email('hire'), password: PASSWORD })
        .expect(200),
    );

    const project = await http()
      .post('/api/v1/projects')
      .set(adminAuth)
      .send({ name: 'Phase One', key: 'P1F', ownerId: admin.id, managerId: admin.id })
      .expect(201);

    const developerRole = await prisma.role.findUniqueOrThrow({
      where: { organizationId_key: { organizationId: org.id, key: 'developer' } },
    });
    await http()
      .post(`/api/v1/projects/${project.body.data.id}/members`)
      .set(adminAuth)
      .send({ userId: invited.body.data.id, roleId: developerRole.id })
      .expect(201);

    const ticket = await http()
      .post('/api/v1/projects/P1F/tickets')
      .set(adminAuth)
      .send({ title: 'First assigned task' })
      .expect(201);
    expect(ticket.body.data.key).toBe('P1F-101');

    const assigned = await http()
      .post(`/api/v1/tickets/${ticket.body.data.id}/assign`)
      .set(adminAuth)
      .send({ assigneeId: invited.body.data.id })
      .expect(201);
    expect(assigned.body.data.assignee.id).toBe(invited.body.data.id);

    const mine = await http().get('/api/v1/my-work?tab=assigned').set(hireAuth).expect(200);
    expect(mine.body.data.some((item: { key: string }) => item.key === 'P1F-101')).toBe(true);
  });
});
