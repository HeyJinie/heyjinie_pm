/**
 * WhatsApp-style chat: employee list with presence, and click-to-open DMs.
 */
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { PasswordService } from '../src/auth/password.service';
import { PermissionsService } from '../src/permissions/permissions.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { PresenceService } from '../src/realtime/presence.service';
import { authHeaders, createTestApp, uniqueSuffix } from './helpers';

const PASSWORD = 'correct horse battery staple';
type Headers = ReturnType<typeof authHeaders>;

describe('Chat contacts and direct messages (e2e)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  const suffix = uniqueSuffix();
  const http = () => request(app.getHttpServer());
  const email = (name: string) => `${name}.${suffix}@e2e.test`;

  let orgId: string;
  let otherOrgId: string;
  const ids: Record<string, string> = {};
  let admin: Headers;
  let developer: Headers;
  let qa: Headers;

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
    await prisma.userRole.create({
      data: { organizationId, userId: user.id, roleId: role.id },
    });
    ids[name] = user.id;
    return user;
  }

  const signIn = async (name: string) =>
    authHeaders(
      await http()
        .post('/api/v1/auth/login')
        .send({ email: email(name), password: PASSWORD })
        .expect(200),
    );

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    const permissions = app.get(PermissionsService);
    await permissions.syncCatalogue();
    orgId = (
      await prisma.organization.create({ data: { name: `Chat ${suffix}`, slug: `chat-${suffix}` } })
    ).id;
    otherOrgId = (
      await prisma.organization.create({ data: { name: `Other ${suffix}`, slug: `oth-${suffix}` } })
    ).id;
    await permissions.ensureSystemRoles(orgId);
    await permissions.ensureSystemRoles(otherOrgId);
    await makeUser(orgId, 'admin', 'org_admin');
    await makeUser(orgId, 'dev', 'developer');
    await makeUser(orgId, 'qa', 'qa_engineer');
    await makeUser(otherOrgId, 'out', 'developer');
    admin = await signIn('admin');
    developer = await signIn('dev');
    qa = await signIn('qa');
  });

  afterAll(async () => {
    await app?.close();
  });

  it('lists every other active employee with online or offline presence', async () => {
    const presence = app.get(PresenceService);
    presence.connect(ids.dev!, 'sock-dev');

    const contacts = await http().get('/api/v1/chat/contacts').set(admin).expect(200);
    const rows = contacts.body.data as {
      id: string;
      name: string;
      online: boolean;
      lastSeenAt: string | null;
    }[];

    expect(rows.map((row) => row.id).sort()).toEqual([ids.dev, ids.qa].sort());
    expect(rows.find((row) => row.id === ids.admin)).toBeUndefined();
    expect(rows.find((row) => row.id === ids.dev)?.online).toBe(true);
    expect(rows.find((row) => row.id === ids.qa)?.online).toBe(false);

    presence.disconnect(ids.dev!, 'sock-dev');
  });

  it('opens the same direct chat when an employee is clicked twice', async () => {
    const first = await http()
      .post('/api/v1/chat/dm')
      .set(admin)
      .send({ userId: ids.dev })
      .expect(201);
    expect(first.body.data.type).toBe('DM');
    expect(first.body.data.peer.id).toBe(ids.dev);

    const second = await http()
      .post('/api/v1/chat/dm')
      .set(admin)
      .send({ userId: ids.dev })
      .expect(201);
    expect(second.body.data.id).toBe(first.body.data.id);

    const fromPeer = await http()
      .post('/api/v1/chat/dm')
      .set(developer)
      .send({ userId: ids.admin })
      .expect(201);
    expect(fromPeer.body.data.id).toBe(first.body.data.id);

    await http()
      .post(`/api/v1/chat/channels/${first.body.data.id}/messages`)
      .set(admin)
      .send({ body: 'Hello from admin' })
      .expect(201);

    const inbox = await http().get('/api/v1/chat/contacts').set(developer).expect(200);
    const adminRow = (
      inbox.body.data as { id: string; unreadCount: number; dmChannelId: string }[]
    ).find((row) => row.id === ids.admin);
    expect(adminRow?.dmChannelId).toBe(first.body.data.id);
    expect(adminRow?.unreadCount).toBeGreaterThan(0);
  });

  it('refuses a direct chat with yourself or someone in another organization', async () => {
    await http().post('/api/v1/chat/dm').set(admin).send({ userId: ids.admin }).expect(400);
    await http().post('/api/v1/chat/dm').set(admin).send({ userId: ids.out }).expect(404);
  });

  it('rings the bell for the other person when a chat message arrives', async () => {
    const dm = await http().post('/api/v1/chat/dm').set(admin).send({ userId: ids.qa }).expect(201);
    await http()
      .post(`/api/v1/chat/channels/${dm.body.data.id}/messages`)
      .set(admin)
      .send({ body: 'Please check the board' })
      .expect(201);

    const recipient = await http().get('/api/v1/notifications').set(qa).expect(200);
    const note = (
      recipient.body.data as {
        eventType: string;
        title: string;
        body: string;
        href: string | null;
      }[]
    ).find(
      (item) => item.eventType === 'chat.message' && item.body.includes('Please check the board'),
    );
    expect(note).toBeDefined();
    expect(note?.title).toContain('admin');
    expect(note?.href).toBe(`/chat?channel=${dm.body.data.id}`);

    const unread = await http().get('/api/v1/notifications/unread-count').set(qa).expect(200);
    expect(unread.body.data.count).toBeGreaterThan(0);

    const sender = await http().get('/api/v1/notifications').set(admin).expect(200);
    expect(
      (sender.body.data as { eventType: string; body: string }[]).some(
        (item) => item.eventType === 'chat.message' && item.body.includes('Please check the board'),
      ),
    ).toBe(false);
  });

  it('creates a group chat with the chosen employees', async () => {
    const created = await http()
      .post('/api/v1/chat/channels')
      .set(admin)
      .send({ type: 'GROUP', name: 'Launch crew', memberIds: [ids.dev, ids.qa] })
      .expect(201);
    expect(created.body.data.type).toBe('GROUP');
    expect(created.body.data.name).toBe('Launch crew');

    const forDev = await http().get('/api/v1/chat/channels').set(developer).expect(200);
    expect(
      (forDev.body.data as { id: string; type: string; name: string }[]).some(
        (channel) => channel.id === created.body.data.id && channel.name === 'Launch crew',
      ),
    ).toBe(true);

    await http()
      .post(`/api/v1/chat/channels/${created.body.data.id}/messages`)
      .set(developer)
      .send({ body: 'Group is ready' })
      .expect(201);

    const notes = await http().get('/api/v1/notifications').set(qa).expect(200);
    expect(
      (notes.body.data as { eventType: string; body: string; href: string | null }[]).some(
        (item) =>
          item.eventType === 'chat.message' &&
          item.body.includes('Group is ready') &&
          item.href === `/chat?channel=${created.body.data.id}`,
      ),
    ).toBe(true);
  });

  it('refuses a group with no other members or someone from another organization', async () => {
    await http()
      .post('/api/v1/chat/channels')
      .set(admin)
      .send({ type: 'GROUP', name: 'Empty group', memberIds: [] })
      .expect(400);
    await http()
      .post('/api/v1/chat/channels')
      .set(admin)
      .send({ type: 'GROUP', name: 'Outsiders', memberIds: [ids.out] })
      .expect(404);
  });
});
