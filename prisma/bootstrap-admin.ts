/**
 * One-time production setup: creates the organization, the permission
 * catalogue and system roles, and the first Super Admin with a temporary
 * password that must be changed at first sign-in.
 *
 *   pnpm admin:bootstrap -- --org "Heyjinie" --slug heyjinie \
 *     --email owner@example.com --name "Owner Name"
 *
 * Safe to run against production (unlike the demo seed). Refuses to run if
 * the organization already has an active Super Admin. Prints the temporary
 * password once; it is never stored in plain text or logged elsewhere.
 * Requires the shared packages to be built (pnpm build:packages).
 */
import { randomInt } from 'node:crypto';
import { PERMISSION_KEYS, PERMISSIONS, SUPER_ADMIN_ROLE, SYSTEM_ROLES } from '@hey/shared-types';
import { PrismaClient } from '@prisma/client';
import argon2 from 'argon2';

const USAGE =
  'Usage: pnpm admin:bootstrap -- --org "Company name" --slug company-slug --email owner@example.com --name "Full Name"';

function fail(message: string): never {
  console.error(`admin:bootstrap: ${message}`);
  process.exit(1);
}

function readArgs(argv: string[]) {
  const args: Record<string, string> = {};
  for (let i = 0; i < argv.length; i += 1) {
    const key = argv[i];
    if (key?.startsWith('--')) args[key.slice(2)] = (argv[i + 1] ?? '').trim();
  }
  const org = args.org;
  const slug = args.slug?.toLowerCase();
  const email = args.email?.toLowerCase();
  const name = args.name;
  if (!org || !slug || !email || !name) fail(`missing arguments.\n${USAGE}`);
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug) || slug.length > 100) {
    fail('--slug must be lowercase letters, numbers and dashes, e.g. heyjinie');
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254)
    fail('--email is not a valid email address');
  if (org.length > 200 || name.length > 200)
    fail('--org and --name must be 200 characters or fewer');
  return { org, slug, email, name };
}

/** Same alphabet and length as the API's temporary passwords. */
function temporaryPassword(length = 14): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  let value = '';
  for (let i = 0; i < length; i += 1) value += alphabet[randomInt(alphabet.length)];
  return value;
}

async function main(): Promise<void> {
  const input = readArgs(process.argv.slice(2));
  const prisma = new PrismaClient();
  try {
    const password = temporaryPassword();
    // Same Argon2id parameters as the API's PasswordService.
    const passwordHash = await argon2.hash(password, {
      type: argon2.argon2id,
      memoryCost: 19_456,
      timeCost: 2,
      parallelism: 1,
    });

    const user = await prisma.$transaction(
      async (tx) => {
        const organization = await tx.organization.upsert({
          where: { slug: input.slug },
          update: {},
          create: { name: input.org, slug: input.slug },
        });

        const activeSuperAdmins = await tx.userRole.count({
          where: {
            organizationId: organization.id,
            role: { key: SUPER_ADMIN_ROLE },
            user: { status: 'ACTIVE', deletedAt: null },
          },
        });
        if (activeSuperAdmins > 0) {
          throw new Error(
            `organization "${input.slug}" already has an active Super Admin. Sign in as them and use Administration instead.`,
          );
        }

        for (const key of PERMISSION_KEYS) {
          await tx.permission.upsert({
            where: { key },
            update: { ...PERMISSIONS[key] },
            create: { key, ...PERMISSIONS[key] },
          });
        }
        const permissionIds = new Map(
          (await tx.permission.findMany({ select: { id: true, key: true } })).map((p) => [
            p.key,
            p.id,
          ]),
        );
        let superAdminRoleId = '';
        for (const definition of SYSTEM_ROLES) {
          const existing = await tx.role.findUnique({
            where: { organizationId_key: { organizationId: organization.id, key: definition.key } },
          });
          const role =
            existing ??
            (await tx.role.create({
              data: {
                organizationId: organization.id,
                key: definition.key,
                name: definition.name,
                description: definition.description,
                isSystem: true,
              },
            }));
          if (!existing || definition.key === SUPER_ADMIN_ROLE) {
            await tx.rolePermission.createMany({
              data: definition.permissions.map((key) => ({
                roleId: role.id,
                permissionId: permissionIds.get(key)!,
              })),
              skipDuplicates: true,
            });
          }
          if (definition.key === SUPER_ADMIN_ROLE) superAdminRoleId = role.id;
        }

        const clash = await tx.user.findUnique({
          where: { organizationId_email: { organizationId: organization.id, email: input.email } },
        });
        if (clash) {
          throw new Error(`a user with ${input.email} already exists in "${input.slug}".`);
        }
        const created = await tx.user.create({
          data: {
            organizationId: organization.id,
            name: input.name,
            email: input.email,
            status: 'ACTIVE',
            passwordHash,
            mustChangePassword: true,
          },
        });
        await tx.userRole.create({
          data: { organizationId: organization.id, userId: created.id, roleId: superAdminRoleId },
        });
        await tx.auditLog.create({
          data: {
            organizationId: organization.id,
            actorUserId: null,
            action: 'admin.bootstrapped',
            resourceType: 'user',
            resourceId: created.id,
            metadata: { via: 'pnpm admin:bootstrap', role: SUPER_ADMIN_ROLE },
          },
        });
        return created;
        // One round trip per permission: allow for a remote database (e.g. Neon) far from this PC.
      },
      { timeout: 120_000, maxWait: 30_000 },
    );

    console.log(`Created Super Admin ${user.email} in organization "${input.slug}".`);
    console.log(`Temporary password: ${password}`);
    console.log(
      'Sign in with it now; you will be asked to choose a new password. It is not shown again.',
    );
  } catch (error) {
    fail(error instanceof Error ? error.message : String(error));
  } finally {
    await prisma.$disconnect();
  }
}

void main();
