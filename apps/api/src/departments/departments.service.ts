import { Injectable } from '@nestjs/common';
import type { DepartmentItem } from '@hey/shared-types';
import type { CreateDepartmentInput, UpdateDepartmentInput } from '@hey/shared-validation';
import { AuditService } from '../audit/audit.service';
import type { AuthContext } from '../auth/auth-context';
import { AppException } from '../common/http/app-exception';
import type { RequestMeta } from '../common/http/request-context';
import { OrgRefsService } from '../common/tenancy/org-refs.service';
import { PrismaService } from '../prisma/prisma.service';
import { toUserRef, userRefSelect } from '../users/users.mapper';

const departmentSelect = {
  id: true,
  name: true,
  description: true,
  isActive: true,
  head: { select: userRefSelect },
  _count: { select: { members: { where: { deletedAt: null, status: { not: 'DEACTIVATED' } } } } },
} as const;

type Row = {
  id: string;
  name: string;
  description: string | null;
  isActive: boolean;
  head: { id: string; name: string; email: string; avatarUrl: string | null } | null;
  _count: { members: number };
};

const toItem = (row: Row): DepartmentItem => ({
  id: row.id,
  name: row.name,
  description: row.description,
  isActive: row.isActive,
  head: row.head ? toUserRef(row.head) : null,
  memberCount: row._count.members,
});

@Injectable()
export class DepartmentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly refs: OrgRefsService,
    private readonly audit: AuditService,
  ) {}

  async list(auth: AuthContext, includeInactive: boolean): Promise<DepartmentItem[]> {
    const rows = await this.prisma.department.findMany({
      where: {
        organizationId: auth.organizationId,
        ...(includeInactive ? {} : { isActive: true }),
      },
      orderBy: [{ isActive: 'desc' }, { name: 'asc' }],
      select: departmentSelect,
    });
    return rows.map(toItem);
  }

  async create(
    auth: AuthContext,
    input: CreateDepartmentInput,
    meta: RequestMeta,
  ): Promise<DepartmentItem> {
    if (input.headUserId) await this.refs.user(auth.organizationId, input.headUserId, 'headUserId');
    await this.assertNameFree(auth, input.name);
    const row = await this.prisma.$transaction(async (tx) => {
      const created = await tx.department.create({
        data: {
          organizationId: auth.organizationId,
          name: input.name,
          description: input.description ?? null,
          headUserId: input.headUserId ?? null,
        },
        select: departmentSelect,
      });
      await this.audit.record(
        {
          organizationId: auth.organizationId,
          actorUserId: auth.userId,
          action: 'department.created',
          resourceType: 'department',
          resourceId: created.id,
          meta,
          metadata: { name: input.name },
        },
        tx,
      );
      return created;
    });
    return toItem(row);
  }

  /** Deactivation keeps employees' department references (PRD 4.2: preserve history). */
  async update(
    auth: AuthContext,
    id: string,
    input: UpdateDepartmentInput,
    meta: RequestMeta,
  ): Promise<DepartmentItem> {
    const existing = await this.prisma.department.findFirst({
      where: { id, organizationId: auth.organizationId },
      select: { id: true, name: true, isActive: true },
    });
    if (!existing) throw AppException.notFound('Department not found.');
    if (input.headUserId) await this.refs.user(auth.organizationId, input.headUserId, 'headUserId');
    if (input.name && input.name.toLowerCase() !== existing.name.toLowerCase()) {
      await this.assertNameFree(auth, input.name);
    }

    const action =
      input.isActive === false && existing.isActive
        ? 'department.deactivated'
        : input.isActive === true && !existing.isActive
          ? 'department.reactivated'
          : 'department.updated';

    const row = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.department.update({
        where: { id },
        data: {
          ...input,
          ...(input.isActive === false && existing.isActive ? { deactivatedAt: new Date() } : {}),
          ...(input.isActive === true ? { deactivatedAt: null } : {}),
        },
        select: departmentSelect,
      });
      await this.audit.record(
        {
          organizationId: auth.organizationId,
          actorUserId: auth.userId,
          action,
          resourceType: 'department',
          resourceId: id,
          meta,
          metadata: { fields: Object.keys(input) },
        },
        tx,
      );
      return updated;
    });
    return toItem(row);
  }

  private async assertNameFree(auth: AuthContext, name: string): Promise<void> {
    const clash = await this.prisma.department.findFirst({
      where: { organizationId: auth.organizationId, name: { equals: name, mode: 'insensitive' } },
      select: { id: true },
    });
    if (clash) {
      throw AppException.conflict('A department with this name already exists.', [
        { path: 'name', message: 'Already in use' },
      ]);
    }
  }
}
