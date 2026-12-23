import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { AppException } from '../http/app-exception';

/**
 * Validates IDs supplied in request bodies against the caller's organization
 * (ADR 003). Composite foreign keys enforce the same rule in the database;
 * this gives users a clear field error instead of a constraint failure, and
 * never reveals whether the ID exists in another organization.
 */
@Injectable()
export class OrgRefsService {
  constructor(private readonly prisma: PrismaService) {}

  async user(
    organizationId: string,
    userId: string,
    path: string,
    options: { allowDeactivated?: boolean } = {},
  ): Promise<void> {
    const found = await this.prisma.user.findFirst({
      where: {
        id: userId,
        organizationId,
        deletedAt: null,
        ...(options.allowDeactivated ? {} : { status: { not: 'DEACTIVATED' } }),
      },
      select: { id: true },
    });
    if (!found) throw AppException.validation([{ path, message: 'Choose an active employee' }]);
  }

  async department(organizationId: string, departmentId: string, path: string): Promise<void> {
    const found = await this.prisma.department.findFirst({
      where: { id: departmentId, organizationId, isActive: true },
      select: { id: true },
    });
    if (!found) throw AppException.validation([{ path, message: 'Choose an active department' }]);
  }

  async team(organizationId: string, teamId: string, path: string): Promise<void> {
    const found = await this.prisma.team.findFirst({
      where: { id: teamId, organizationId, isActive: true },
      select: { id: true },
    });
    if (!found) throw AppException.validation([{ path, message: 'Choose an active team' }]);
  }

  async roles(organizationId: string, roleIds: string[], path: string) {
    const roles = await this.prisma.role.findMany({
      where: { id: { in: roleIds }, organizationId },
      select: {
        id: true,
        key: true,
        permissions: { select: { permission: { select: { key: true } } } },
      },
    });
    if (roles.length !== new Set(roleIds).size) {
      throw AppException.validation([{ path, message: 'One or more roles do not exist' }]);
    }
    return roles;
  }
}
