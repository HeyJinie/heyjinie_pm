/**
 * TDD spec (written before the implementation): `pnpm admin:bootstrap`, the
 * one-time command that creates the company and its first Super Admin in a
 * fresh production database (the demo seed refuses to run in production).
 */
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { PasswordService } from '../src/auth/password.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, uniqueSuffix } from './helpers';

const ROOT = resolve(__dirname, '../../..');

function bootstrap(args: string[]) {
  const result = spawnSync('pnpm', ['-s', 'admin:bootstrap', '--', ...args], {
    cwd: ROOT,
    shell: true,
    encoding: 'utf8',
    // Same as production: no demo seed, nothing interactive.
    env: { ...process.env, NODE_ENV: 'production' },
  });
  return { code: result.status, out: `${result.stdout}\n${result.stderr}` };
}

describe('admin:bootstrap (e2e)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  const suffix = uniqueSuffix();
  const slug = `boot-${suffix}`;
  const email = `owner.${suffix}@e2e.test`;

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    await app?.close();
  });

  it('creates the organization, all roles and a Super Admin who must change the password', () => {
    const run = bootstrap([
      '--org',
      `"Boot ${suffix}"`,
      '--slug',
      slug,
      '--email',
      email,
      '--name',
      '"Company Owner"',
    ]);
    expect(run.code).toBe(0);
    expect(run.out).toMatch(/Temporary password: \S{12,}/);
  }, 60_000);

  it('stores the account correctly and the printed password works', async () => {
    const org = await prisma.organization.findUniqueOrThrow({ where: { slug } });
    const roles = await prisma.role.findMany({ where: { organizationId: org.id } });
    expect(roles.map((r) => r.key)).toEqual(
      expect.arrayContaining(['super_admin', 'employee', 'viewer']),
    );
    expect(roles).toHaveLength(10);

    const user = await prisma.user.findFirstOrThrow({
      where: { organizationId: org.id, email },
      include: { roles: { include: { role: true } } },
    });
    expect(user).toMatchObject({
      name: 'Company Owner',
      status: 'ACTIVE',
      mustChangePassword: true,
    });
    expect(user.roles.map((r) => r.role.key)).toEqual(['super_admin']);
    expect(user.passwordHash).toMatch(/^\$argon2id\$/);

    const audit = await prisma.auditLog.findFirst({
      where: { organizationId: org.id, action: 'admin.bootstrapped' },
    });
    expect(audit?.resourceId).toBe(user.id);
    expect(JSON.stringify(audit)).not.toMatch(/argon2|Temporary/);
  });

  it('refuses to run again once the organization has an active Super Admin', () => {
    const run = bootstrap([
      '--org',
      `"Boot ${suffix}"`,
      '--slug',
      slug,
      '--email',
      `other.${suffix}@e2e.test`,
      '--name',
      'Other',
    ]);
    expect(run.code).not.toBe(0);
    expect(run.out).toMatch(/already has an active Super Admin/);
  }, 60_000);

  it('rejects missing or invalid input without writing anything', async () => {
    const badSlug = `boot-bad-${suffix}`;
    for (const args of [
      ['--org', 'X', '--slug', badSlug, '--email', 'not-an-email', '--name', 'X'],
      ['--org', 'X', '--slug', '"Bad Slug!"', '--email', `x.${suffix}@e2e.test`, '--name', 'X'],
      ['--slug', badSlug, '--email', `x.${suffix}@e2e.test`],
    ]) {
      const run = bootstrap(args);
      expect(run.code).not.toBe(0);
    }
    expect(await prisma.organization.findUnique({ where: { slug: badSlug } })).toBeNull();
  }, 120_000);

  it('the printed password signs in (password hash check)', async () => {
    // Re-run on a fresh organization to capture a password we can verify.
    const freshSlug = `boot-pw-${suffix}`;
    const freshEmail = `pw.${suffix}@e2e.test`;
    const run = bootstrap([
      '--org',
      'PW',
      '--slug',
      freshSlug,
      '--email',
      freshEmail,
      '--name',
      'PW',
    ]);
    expect(run.code).toBe(0);
    const password = run.out.match(/Temporary password: (\S+)/)?.[1];
    const user = await prisma.user.findFirstOrThrow({ where: { email: freshEmail } });
    expect(await app.get(PasswordService).verify(user.passwordHash, password!)).toBe(true);
  }, 60_000);
});
