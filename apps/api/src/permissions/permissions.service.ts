import { HttpStatus, Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import {
  ERROR_CODES,
  PERMISSION_KEYS,
  PERMISSIONS,
  SUPER_ADMIN_ROLE,
  SYSTEM_ROLES,
  type PermissionKey,
} from '@hey/shared-types';
import type { AuthContext } from '../auth/auth-context';
import { AppException } from '../common/http/app-exception';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class PermissionsService implements OnApplicationBootstrap {
  private readonly logger = new Logger(PermissionsService.name);

  constructor(private readonly prisma: PrismaService) {}

  /** Keeps the database catalogue and each organization's system roles in sync with code. */
  async onApplicationBootstrap(): Promise<void> {
    try {
      await this.syncCatalogue();
      const orgs = await this.prisma.organization.findMany({ select: { id: true } });
      for (const org of orgs) await this.ensureSystemRoles(org.id);
    } catch (error) {
      // The API must still start (and report health) if the database is down.
      this.logger.error({ err: error }, 'Permission catalogue sync failed');
    }
  }

  async syncCatalogue(): Promise<void> {
    for (const key of PERMISSION_KEYS) {
      const { category, description } = PERMISSIONS[key];
      await this.prisma.permission.upsert({
        where: { key },
        update: { category, description },
        create: { key, category, description },
      });
    }
  }

  /**
   * Creates missing system roles with their default permissions. Existing
   * roles keep admin customizations, except Super Admin, which always holds
   * every permission.
   */
  async ensureSystemRoles(
    organizationId: string,
    tx: Prisma.TransactionClient = this.prisma,
  ): Promise<void> {
    const catalogue = await tx.permission.findMany({ select: { id: true, key: true } });
    const idByKey = new Map(catalogue.map((p) => [p.key, p.id]));

    for (const definition of SYSTEM_ROLES) {
      const existing = await tx.role.findUnique({
        where: { organizationId_key: { organizationId, key: definition.key } },
        select: { id: true },
      });
      const role =
        existing ??
        (await tx.role.create({
          data: {
            organizationId,
            key: definition.key,
            name: definition.name,
            description: definition.description,
            isSystem: true,
          },
          select: { id: true },
        }));

      if (!existing || definition.key === SUPER_ADMIN_ROLE) {
        await tx.rolePermission.createMany({
          data: definition.permissions.map((key) => ({
            roleId: role.id,
            permissionId: idByKey.get(key)!,
          })),
          skipDuplicates: true,
        });
      }
    }
  }

  /** The caller's organization-level permissions, resolved live from the database. */
  async forUser(auth: Pick<AuthContext, 'userId' | 'organizationId'>): Promise<Set<PermissionKey>> {
    const rows = await this.prisma.permission.findMany({
      where: {
        roles: {
          some: {
            role: {
              organizationId: auth.organizationId,
              users: { some: { userId: auth.userId } },
            },
          },
        },
      },
      select: { key: true },
    });
    return new Set(rows.map((r) => r.key as PermissionKey));
  }

  async rolePermissionKeys(roleId: string): Promise<PermissionKey[]> {
    const rows = await this.prisma.rolePermission.findMany({
      where: { roleId },
      select: { permission: { select: { key: true } } },
    });
    return rows.map((r) => r.permission.key as PermissionKey);
  }

  /**
   * Anti-escalation rule: nobody can grant a permission they do not hold
   * themselves, whether by assigning a role or by editing a role's permissions.
   */
  assertCanGrant(actor: Set<PermissionKey>, requested: Iterable<PermissionKey>): void {
    const missing = [...requested].filter((key) => !actor.has(key));
    if (missing.length > 0) {
      throw new AppException(
        ERROR_CODES.FORBIDDEN,
        'You cannot grant permissions that you do not have yourself.',
        HttpStatus.FORBIDDEN,
        missing.map((key) => ({ path: 'permissions', message: key })),
      );
    }
  }

  /** Throws if removing super-admin access from `userId` would leave no active Super Admin. */
  async assertNotLastSuperAdmin(organizationId: string, userId: string): Promise<void> {
    const others = await this.prisma.userRole.count({
      where: {
        organizationId,
        role: { key: SUPER_ADMIN_ROLE },
        userId: { not: userId },
        user: { status: 'ACTIVE', deletedAt: null },
      },
    });
    const isSuperAdmin = await this.prisma.userRole.count({
      where: { organizationId, userId, role: { key: SUPER_ADMIN_ROLE } },
    });
    if (isSuperAdmin > 0 && others === 0) {
      throw AppException.conflict('The organization must keep at least one active Super Admin.');
    }
  }
}
