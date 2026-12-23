import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { SUPER_ADMIN_ROLE, type PermissionKey } from '@hey/shared-types';
import type { AuthContext } from '../auth/auth-context';
import { AppException } from '../common/http/app-exception';
import { PermissionsService } from '../permissions/permissions.service';
import { PrismaService } from '../prisma/prisma.service';

const ORG_WIDE_ROLES = new Set([SUPER_ADMIN_ROLE, 'org_admin']);

export type ProjectAccess = {
  projectId: string;
  key: string;
  status: string;
  visibility: string;
  membershipRoleId: string | null;
  orgWide: boolean;
  permissions: Set<PermissionKey>;
};

/**
 * Project membership and effective permissions (PRD 3.3, P1-20).
 * Guessing a project UUID from another project or organization returns 404.
 */
@Injectable()
export class ProjectAccessService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly permissions: PermissionsService,
  ) {}

  async roleKeys(auth: AuthContext): Promise<string[]> {
    const rows = await this.prisma.userRole.findMany({
      where: { organizationId: auth.organizationId, userId: auth.userId },
      select: { role: { select: { key: true } } },
    });
    return rows.map((row) => row.role.key);
  }

  async isOrgWide(auth: AuthContext): Promise<boolean> {
    const keys = await this.roleKeys(auth);
    return keys.some((key) => ORG_WIDE_ROLES.has(key));
  }

  /** Projects the caller may see: membership, organization visibility, or org-wide roles. */
  async visibleProjectsWhere(
    auth: AuthContext,
    orgPermissions: Set<PermissionKey>,
  ): Promise<Prisma.ProjectWhereInput> {
    if (await this.isOrgWide(auth)) return { organizationId: auth.organizationId };
    return {
      organizationId: auth.organizationId,
      OR: [
        { members: { some: { userId: auth.userId } } },
        ...(orgPermissions.has('projects.read') ? [{ visibility: 'ORGANIZATION' as const }] : []),
      ],
    };
  }

  /**
   * Resolves a project by UUID or key inside the caller's organization and
   * checks that the caller may see it. Missing and unauthorized both 404.
   */
  async requireVisible(
    auth: AuthContext,
    idOrKey: string,
    orgPermissions: Set<PermissionKey>,
  ): Promise<ProjectAccess> {
    const project = await this.findProject(auth.organizationId, idOrKey);
    if (!project) throw AppException.notFound('Project not found.');

    const orgWide = await this.isOrgWide(auth);
    const membership = await this.prisma.projectMember.findUnique({
      where: { projectId_userId: { projectId: project.id, userId: auth.userId } },
      select: { roleId: true },
    });

    const canSeeOrganization =
      project.visibility === 'ORGANIZATION' && orgPermissions.has('projects.read');
    if (!orgWide && !membership && !canSeeOrganization) {
      throw AppException.notFound('Project not found.');
    }

    const permissions = await this.effectivePermissions(
      auth,
      orgPermissions,
      membership?.roleId ?? null,
      orgWide,
    );
    return {
      projectId: project.id,
      key: project.key,
      status: project.status,
      visibility: project.visibility,
      membershipRoleId: membership?.roleId ?? null,
      orgWide,
      permissions,
    };
  }

  requirePermission(access: ProjectAccess, key: PermissionKey): void {
    if (!access.permissions.has(key)) throw AppException.forbidden();
  }

  async findProject(organizationId: string, idOrKey: string) {
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(idOrKey);
    return this.prisma.project.findFirst({
      where: {
        organizationId,
        ...(isUuid ? { id: idOrKey } : { key: idOrKey.toUpperCase() }),
      },
      select: {
        id: true,
        key: true,
        status: true,
        visibility: true,
        ownerId: true,
        managerId: true,
      },
    });
  }

  private async effectivePermissions(
    auth: AuthContext,
    orgPermissions: Set<PermissionKey>,
    membershipRoleId: string | null,
    orgWide: boolean,
  ): Promise<Set<PermissionKey>> {
    if (orgWide || (await this.roleKeys(auth)).includes(SUPER_ADMIN_ROLE)) {
      return new Set(orgPermissions);
    }
    if (!membershipRoleId) {
      // Organization-visible projects grant read-only access to non-members.
      return new Set(
        [...orgPermissions].filter((key) => key === 'projects.read' || key.endsWith('.read')),
      );
    }
    const roleKeys = await this.permissions.rolePermissionKeys(membershipRoleId);
    return new Set(roleKeys.filter((key) => orgPermissions.has(key)));
  }
}
