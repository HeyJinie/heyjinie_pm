import { Injectable } from '@nestjs/common';
import {
  PERMISSION_KEYS,
  PERMISSIONS,
  SUPER_ADMIN_ROLE,
  type PermissionItem,
  type PermissionKey,
  type RoleItem,
} from '@hey/shared-types';
import type {
  CreateRoleInput,
  SetRolePermissionsInput,
  UpdateRoleInput,
} from '@hey/shared-validation';
import { AuditService } from '../audit/audit.service';
import type { AuthContext } from '../auth/auth-context';
import { AppException } from '../common/http/app-exception';
import type { RequestMeta } from '../common/http/request-context';
import { PermissionsService } from '../permissions/permissions.service';
import { PrismaService } from '../prisma/prisma.service';

const roleSelect = {
  id: true,
  key: true,
  name: true,
  description: true,
  isSystem: true,
  permissions: { select: { permission: { select: { key: true } } } },
  _count: { select: { users: true } },
} as const;

type RoleRow = {
  id: string;
  key: string;
  name: string;
  description: string | null;
  isSystem: boolean;
  permissions: { permission: { key: string } }[];
  _count: { users: number };
};

function toRoleItem(row: RoleRow): RoleItem {
  const order = new Map(PERMISSION_KEYS.map((key, index) => [key, index]));
  return {
    id: row.id,
    key: row.key,
    name: row.name,
    description: row.description,
    isSystem: row.isSystem,
    permissions: row.permissions
      .map((p) => p.permission.key as PermissionKey)
      .sort((a, b) => (order.get(a) ?? 0) - (order.get(b) ?? 0)),
    userCount: row._count.users,
  };
}

@Injectable()
export class RolesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly permissions: PermissionsService,
    private readonly audit: AuditService,
  ) {}

  catalogue(): PermissionItem[] {
    return PERMISSION_KEYS.map((key) => ({ key, ...PERMISSIONS[key] }));
  }

  async list(auth: AuthContext): Promise<RoleItem[]> {
    const rows = await this.prisma.role.findMany({
      where: { organizationId: auth.organizationId },
      orderBy: [{ isSystem: 'desc' }, { name: 'asc' }],
      select: roleSelect,
    });
    // System roles in PRD 3.1 order, custom roles after them.
    const systemOrder = [
      'super_admin',
      'org_admin',
      'project_manager',
      'scrum_master',
      'team_lead',
      'developer',
      'designer',
      'qa_engineer',
      'employee',
      'viewer',
    ];
    return rows.map(toRoleItem).sort((a, b) => {
      const ai = systemOrder.indexOf(a.key);
      const bi = systemOrder.indexOf(b.key);
      if (ai !== -1 || bi !== -1) return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi);
      return a.name.localeCompare(b.name);
    });
  }

  async create(
    auth: AuthContext,
    input: CreateRoleInput,
    actor: Set<PermissionKey>,
    meta: RequestMeta,
  ): Promise<RoleItem> {
    this.permissions.assertCanGrant(actor, input.permissions);
    const exists = await this.prisma.role.findUnique({
      where: { organizationId_key: { organizationId: auth.organizationId, key: input.key } },
      select: { id: true },
    });
    if (exists) {
      throw AppException.conflict('A role with this key already exists.', [
        { path: 'key', message: 'Already in use' },
      ]);
    }
    const ids = await this.permissionIds(input.permissions);
    const role = await this.prisma.$transaction(async (tx) => {
      const created = await tx.role.create({
        data: {
          organizationId: auth.organizationId,
          key: input.key,
          name: input.name,
          description: input.description ?? null,
          permissions: { create: ids.map((permissionId) => ({ permissionId })) },
        },
        select: roleSelect,
      });
      await this.audit.record(
        {
          organizationId: auth.organizationId,
          actorUserId: auth.userId,
          action: 'role.created',
          resourceType: 'role',
          resourceId: created.id,
          meta,
          metadata: { key: input.key, permissions: input.permissions },
        },
        tx,
      );
      return created;
    });
    return toRoleItem(role);
  }

  async update(
    auth: AuthContext,
    roleId: string,
    input: UpdateRoleInput,
    meta: RequestMeta,
  ): Promise<RoleItem> {
    const role = await this.findInOrg(auth, roleId);
    if (role.isSystem && input.name !== undefined && input.name !== role.name) {
      throw AppException.conflict('System roles cannot be renamed.');
    }
    const updated = await this.prisma.$transaction(async (tx) => {
      const row = await tx.role.update({ where: { id: roleId }, data: input, select: roleSelect });
      await this.audit.record(
        {
          organizationId: auth.organizationId,
          actorUserId: auth.userId,
          action: 'role.updated',
          resourceType: 'role',
          resourceId: roleId,
          meta,
          metadata: { fields: Object.keys(input) },
        },
        tx,
      );
      return row;
    });
    return toRoleItem(updated);
  }

  async setPermissions(
    auth: AuthContext,
    roleId: string,
    input: SetRolePermissionsInput,
    actor: Set<PermissionKey>,
    meta: RequestMeta,
  ): Promise<RoleItem> {
    const role = await this.findInOrg(auth, roleId);
    if (role.key === SUPER_ADMIN_ROLE) {
      throw AppException.conflict('Super Admin always has every permission.');
    }
    const current = new Set(await this.permissions.rolePermissionKeys(roleId));
    const next = new Set(input.permissions);
    const added = [...next].filter((key) => !current.has(key));
    const removed = [...current].filter((key) => !next.has(key));
    this.permissions.assertCanGrant(actor, [...added, ...removed]);

    const ids = await this.permissionIds([...next]);
    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.rolePermission.deleteMany({ where: { roleId } });
      await tx.rolePermission.createMany({
        data: ids.map((permissionId) => ({ roleId, permissionId })),
      });
      await this.audit.record(
        {
          organizationId: auth.organizationId,
          actorUserId: auth.userId,
          action: 'role.permissions.changed',
          resourceType: 'role',
          resourceId: roleId,
          meta,
          metadata: { added, removed },
        },
        tx,
      );
      return tx.role.findUniqueOrThrow({ where: { id: roleId }, select: roleSelect });
    });
    return toRoleItem(updated);
  }

  private async findInOrg(auth: AuthContext, roleId: string) {
    const role = await this.prisma.role.findFirst({
      where: { id: roleId, organizationId: auth.organizationId },
      select: { id: true, key: true, name: true, isSystem: true },
    });
    if (!role) throw AppException.notFound('Role not found.');
    return role;
  }

  private async permissionIds(keys: PermissionKey[]): Promise<string[]> {
    if (keys.length === 0) return [];
    const rows = await this.prisma.permission.findMany({
      where: { key: { in: keys } },
      select: { id: true },
    });
    return rows.map((r) => r.id);
  }
}
