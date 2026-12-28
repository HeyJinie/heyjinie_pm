/**
 * TDD spec (written before the implementation): live connections when the
 * web app and the API run on different domains (Vercel + Railway).
 *
 * The browser asks the API for a short-lived ticket through the web proxy
 * (cookie + CSRF), then opens Socket.IO on the API domain with that ticket.
 * Connections from websites other than our own are refused.
 */
import type { AddressInfo } from 'node:net';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { io, type Socket } from 'socket.io-client';
import request from 'supertest';
import { PasswordService } from '../src/auth/password.service';
import { PermissionsService } from '../src/permissions/permissions.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { authHeaders, createTestApp, uniqueSuffix } from './helpers';

const PASSWORD = 'correct horse battery staple';
const OUR_ORIGIN = 'http://localhost:3000';

type Outcome = 'accepted' | 'refused';

describe('Realtime connections (e2e)', () => {
  let app: NestExpressApplication;
  let baseUrl: string;
  let headers: ReturnType<typeof authHeaders>;
  const suffix = uniqueSuffix();
  const sockets: Socket[] = [];
  const http = () => request(app.getHttpServer());

  /**
   * Opens a socket the way a browser on another domain would (no cookie).
   * "accepted" = the server kept the connection and sent our own presence
   * event; "refused" = the server disconnected us or the handshake failed.
   */
  function connect(auth: Record<string, unknown>, origin = OUR_ORIGIN): Promise<Outcome> {
    return new Promise((resolve) => {
      const socket = io(baseUrl, {
        path: '/socket.io',
        transports: ['websocket'],
        auth,
        extraHeaders: { origin },
        reconnection: false,
        timeout: 4000,
      });
      sockets.push(socket);
      const done = (outcome: Outcome) => {
        clearTimeout(timer);
        socket.removeAllListeners();
        socket.close();
        resolve(outcome);
      };
      const timer = setTimeout(() => done('refused'), 4000);
      socket.on('presence', () => done('accepted'));
      socket.on('disconnect', () => done('refused'));
      socket.on('connect_error', () => done('refused'));
    });
  }

  const ticket = async () =>
    (await http().post('/api/v1/realtime/ticket').set(headers).expect(200)).body.data
      .ticket as string;

  beforeAll(async () => {
    app = await createTestApp();
    await app.listen(0);
    baseUrl = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}`;

    const prisma = app.get(PrismaService);
    const permissions = app.get(PermissionsService);
    await permissions.syncCatalogue();
    const orgId = (
      await prisma.organization.create({ data: { name: `RT ${suffix}`, slug: `rt-${suffix}` } })
    ).id;
    await permissions.ensureSystemRoles(orgId);
    const email = `rt.${suffix}@e2e.test`;
    await prisma.user.create({
      data: {
        organizationId: orgId,
        name: 'Realtime User',
        email,
        status: 'ACTIVE',
        passwordHash: await app.get(PasswordService).hash(PASSWORD),
      },
    });
    headers = authHeaders(
      await http().post('/api/v1/auth/login').send({ email, password: PASSWORD }).expect(200),
    );
  });

  afterAll(async () => {
    for (const socket of sockets) socket.close();
    await app?.close();
  });

  describe('POST /realtime/ticket', () => {
    it('needs a signed-in session', async () => {
      await http().post('/api/v1/realtime/ticket').expect(401);
    });

    it('needs the CSRF token', async () => {
      await http().post('/api/v1/realtime/ticket').set('Cookie', headers.Cookie).expect(403);
    });

    it('returns a short-lived ticket that is not the session cookie', async () => {
      const res = await http().post('/api/v1/realtime/ticket').set(headers).expect(200);
      expect(typeof res.body.data.ticket).toBe('string');
      const expiresIn = new Date(res.body.data.expiresAt).getTime() - Date.now();
      expect(expiresIn).toBeGreaterThan(0);
      expect(expiresIn).toBeLessThanOrEqual(60_000);
      expect(headers.Cookie).not.toContain(res.body.data.ticket);
    });
  });

  describe('socket handshake', () => {
    it('accepts a valid ticket without any cookie (cross-domain)', async () => {
      await expect(connect({ ticket: await ticket() })).resolves.toBe('accepted');
    });

    it('refuses a missing or made-up ticket', async () => {
      await expect(connect({})).resolves.toBe('refused');
      await expect(connect({ ticket: 'made.up' })).resolves.toBe('refused');
    });

    it('refuses connections from other websites, even with a valid ticket', async () => {
      await expect(connect({ ticket: await ticket() }, 'https://evil.example')).resolves.toBe(
        'refused',
      );
    });

    it('stops accepting tickets once the session is signed out', async () => {
      const valid = await ticket();
      await http().post('/api/v1/auth/logout').set(headers).expect(204);
      await expect(connect({ ticket: valid })).resolves.toBe('refused');
    });
  });
});
