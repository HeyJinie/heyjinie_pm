import { Inject, Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import {
  DEFAULT_ROLE,
  SUPER_ADMIN_ROLE,
  type CreatedAccount,
  type PermissionKey,
  type UserDetail,
  type UserListItem,
} from '@hey/shared-types';
import {
  toSkipTake,
  type CreateAccountInput,
  type InviteUserInput,
  type ListUsersQuery,
  type UpdateUserInput,
  type UpdateUserStatusInput,
} from '@hey/shared-validation';
import { AuditService } from '../audit/audit.service';
import type { AuthContext } from '../auth/auth-context';
import { PasswordService } from '../auth/password.service';
import { SessionService } from '../auth/session.service';
import { generateTemporaryPassword } from '../auth/temporary-password';
import { generateToken } from '../auth/tokens';
import { AppException } from '../common/http/app-exception';
import { Paginated } from '../common/http/paginated';
import type { RequestMeta } from '../common/http/request-context';
import { OrgRefsService } from '../common/tenancy/org-refs.service';
import { APP_CONFIG, type AppConfig } from '../config/config.module';
import { MailService } from '../mail/mail.service';
import { invitationEmail } from '../mail/templates';
import { PermissionsService } from '../permissions/permissions.service';
import { PrismaService } from '../prisma/prisma.service';
import { toUserDetail, toUserListItem, userDetailSelect, userListSelect } from './users.mapper';

export const INVITATION_TTL_DAYS = 7;

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly refs: OrgRefsService,
    private readonly permissions: PermissionsService,
    private readonly sessions: SessionService,
    private readonly passwords: PasswordService,
    private readonly audit: AuditService,
    private readonly mail: MailService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  async list(auth: AuthContext, query: ListUsersQuery): Promise<Paginated<UserListItem>> {
    const where: Prisma.UserWhereInput = {
      organizationId: auth.organizationId,
      deletedAt: null,
      ...(query.status ? { status: query.status } : {}),
      ...(query.departmentId ? { departmentId: query.departmentId } : {}),
      ...(query.teamId ? { teamMemberships: { some: { teamId: query.teamId } } } : {}),
      ...(query.roleId ? { roles: { some: { roleId: query.roleId } } } : {}),
      ...(query.q
        ? {
            OR: [
              { name: { contains: query.q, mode: 'insensitive' } },
              { email: { contains: query.q, mode: 'insensitive' } },
              { designation: { contains: query.q, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    const orderBy: Prisma.UserOrderByWithRelationInput[] = [
      query.sort.field === 'lastLoginAt'
        ? { lastLoginAt: { sort: query.sort.direction, nulls: 'last' } }
        : { [query.sort.field]: query.sort.direction },
      { id: 'asc' }, // Stable order across pages.
    ];
    const [rows, totalItems] = await this.prisma.$transaction([
      this.prisma.user.findMany({ where, orderBy, select: userListSelect, ...toSkipTake(query) }),
      this.prisma.user.count({ where }),
    ]);
    return new Paginated(rows.map(toUserListItem), { ...query, totalItems });
  }

  async get(
    auth: AuthContext,
    userId: string,
    permissions: Set<PermissionKey>,
  ): Promise<UserDetail> {
    // Everyone may read their own profile; others need users.read.
    if (userId !== auth.userId && !permissions.has('users.read')) throw AppException.forbidden();
    const row = await this.prisma.user.findFirst({
      where: { id: userId, organizationId: auth.organizationId, deletedAt: null },
      select: userDetailSelect,
    });
    if (!row) throw AppException.notFound('Employee not found.');
    return toUserDetail(row);
  }

  async update(
    auth: AuthContext,
    userId: string,
    input: UpdateUserInput,
    meta: RequestMeta,
  ): Promise<UserDetail> {
    const existing = await this.findInOrg(auth, userId);

    if (input.departmentId)
      await this.refs.department(auth.organizationId, input.departmentId, 'departmentId');
    if (input.managerId) {
      if (input.managerId === userId) {
        throw AppException.validation([
          { path: 'managerId', message: 'An employee cannot manage themselves' },
        ]);
      }
      await this.refs.user(auth.organizationId, input.managerId, 'managerId');
      await this.assertNoManagerCycle(auth.organizationId, userId, input.managerId);
    }
    const start = input.workDayStart !== undefined ? input.workDayStart : existing.workDayStart;
    const end = input.workDayEnd !== undefined ? input.workDayEnd : existing.workDayEnd;
    if (start && end && end <= start) {
      throw AppException.validation([
        { path: 'workDayEnd', message: 'End time must be after start time' },
      ]);
    }

    const data: Prisma.UserUncheckedUpdateInput = {
      ...input,
      joinedOn:
        input.joinedOn === undefined ? undefined : input.joinedOn ? new Date(input.joinedOn) : null,
    };
    const row = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.user.update({
        where: { id: userId },
        data,
        select: userDetailSelect,
      });
      await this.audit.record(
        {
          organizationId: auth.organizationId,
          actorUserId: auth.userId,
          action: 'user.updated',
          resourceType: 'user',
          resourceId: userId,
          meta,
          metadata: { fields: Object.keys(input) },
        },
        tx,
      );
      return updated;
    });
    return toUserDetail(row);
  }

  async setStatus(
    auth: AuthContext,
    userId: string,
    input: UpdateUserStatusInput,
    meta: RequestMeta,
  ): Promise<UserDetail> {
    if (userId === auth.userId) {
      throw AppException.conflict('You cannot change the status of your own account.');
    }
    const user = await this.findInOrg(auth, userId);

    if (input.status === 'DEACTIVATED') {
      if (user.status === 'DEACTIVATED') return this.detail(auth, userId);
      await this.permissions.assertNotLastSuperAdmin(auth.organizationId, userId);
      await this.prisma.$transaction(async (tx) => {
        await tx.user.update({ where: { id: userId }, data: { status: 'DEACTIVATED' } });
        const revoked = await this.sessions.revokeAllForUser(userId, 'deactivated', tx);
        await tx.userInvitation.updateMany({
          where: { userId, acceptedAt: null, revokedAt: null },
          data: { revokedAt: new Date() },
        });
        await this.audit.record(
          {
            organizationId: auth.organizationId,
            actorUserId: auth.userId,
            action: 'user.deactivated',
            resourceType: 'user',
            resourceId: userId,
            meta,
            metadata: { previousStatus: user.status, sessionsRevoked: revoked },
          },
          tx,
        );
      });
    } else {
      if (user.status !== 'DEACTIVATED') return this.detail(auth, userId);
      // Someone who never set a password goes back to INVITED and needs a new invitation.
      const status = user.passwordHash ? 'ACTIVE' : 'INVITED';
      await this.prisma.$transaction(async (tx) => {
        await tx.user.update({ where: { id: userId }, data: { status } });
        await this.audit.record(
          {
            organizationId: auth.organizationId,
            actorUserId: auth.userId,
            action: 'user.reactivated',
            resourceType: 'user',
            resourceId: userId,
            meta,
            metadata: { newStatus: status },
          },
          tx,
        );
      });
    }
    return this.detail(auth, userId);
  }

  /**
   * Creates an active account with a temporary password the admin can share.
   * The member must change that password on first sign-in.
   */
  async createAccount(
    auth: AuthContext,
    input: CreateAccountInput,
    actorPermissions: Set<PermissionKey>,
    meta: RequestMeta,
  ): Promise<CreatedAccount> {
    const existing = await this.prisma.user.findUnique({
      where: { organizationId_email: { organizationId: auth.organizationId, email: input.email } },
      select: { id: true },
    });
    if (existing) {
      throw AppException.conflict('An employee with this email already exists.', [
        { path: 'email', message: 'Already registered' },
      ]);
    }
    if (input.departmentId)
      await this.refs.department(auth.organizationId, input.departmentId, 'departmentId');

    const roles = await this.resolveInviteRoles(auth, input.roleIds);
    this.permissions.assertCanGrant(
      actorPermissions,
      roles.flatMap((r) => r.permissions.map((p) => p.permission.key as PermissionKey)),
    );

    const temporaryPassword = generateTemporaryPassword();
    const passwordHash = await this.passwords.hash(temporaryPassword);
    const user = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.user.create({
        data: {
          organizationId: auth.organizationId,
          email: input.email,
          name: input.name,
          designation: input.designation ?? null,
          departmentId: input.departmentId ?? null,
          status: 'ACTIVE',
          passwordHash,
          mustChangePassword: true,
        },
      });
      await tx.userRole.createMany({
        data: roles.map((role) => ({
          organizationId: auth.organizationId,
          userId: saved.id,
          roleId: role.id,
          assignedById: auth.userId,
        })),
        skipDuplicates: true,
      });
      await this.audit.record(
        {
          organizationId: auth.organizationId,
          actorUserId: auth.userId,
          action: 'user.created',
          resourceType: 'user',
          resourceId: saved.id,
          meta,
          metadata: { roles: roles.map((r) => r.key) },
        },
        tx,
      );
      return saved;
    });

    return { user: await this.detail(auth, user.id), temporaryPassword };
  }

  /** Issues a new temporary password and signs the employee out everywhere. */
  async issueTemporaryPassword(
    auth: AuthContext,
    userId: string,
    meta: RequestMeta,
  ): Promise<{ temporaryPassword: string }> {
    if (userId === auth.userId) {
      throw AppException.conflict('You cannot issue a temporary password for your own account.');
    }
    const user = await this.findInOrg(auth, userId);
    if (user.status === 'DEACTIVATED') {
      throw AppException.conflict('Reactivate the employee before issuing a new password.');
    }
    const temporaryPassword = generateTemporaryPassword();
    const passwordHash = await this.passwords.hash(temporaryPassword);
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: userId },
        data: { passwordHash, mustChangePassword: true, status: 'ACTIVE' },
      });
      await this.sessions.revokeAllForUser(userId, 'admin', tx);
      await this.audit.record(
        {
          organizationId: auth.organizationId,
          actorUserId: auth.userId,
          action: 'user.temporary_password.issued',
          resourceType: 'user',
          resourceId: userId,
          meta,
        },
        tx,
      );
    });
    return { temporaryPassword };
  }

  /**
   * Invites a new employee, or re-sends the invitation to someone still in
   * the INVITED state (older links stop working).
   */
  async invite(
    auth: AuthContext,
    input: InviteUserInput,
    actorPermissions: Set<PermissionKey>,
    meta: RequestMeta,
  ): Promise<UserDetail> {
    const existing = await this.prisma.user.findUnique({
      where: { organizationId_email: { organizationId: auth.organizationId, email: input.email } },
      select: { id: true, status: true, deletedAt: true },
    });
    if (existing && (existing.status !== 'INVITED' || existing.deletedAt)) {
      throw AppException.conflict('An employee with this email already exists.', [
        { path: 'email', message: 'Already registered' },
      ]);
    }
    if (input.departmentId)
      await this.refs.department(auth.organizationId, input.departmentId, 'departmentId');

    const roles = await this.resolveInviteRoles(auth, input.roleIds);
    this.permissions.assertCanGrant(
      actorPermissions,
      roles.flatMap((r) => r.permissions.map((p) => p.permission.key as PermissionKey)),
    );

    const { token, tokenHash } = generateToken();
    const user = await this.prisma.$transaction(async (tx) => {
      const saved = existing
        ? await tx.user.update({
            where: { id: existing.id },
            data: {
              name: input.name,
              designation: input.designation,
              departmentId: input.departmentId,
            },
          })
        : await tx.user.create({
            data: {
              organizationId: auth.organizationId,
              email: input.email,
              name: input.name,
              designation: input.designation ?? null,
              departmentId: input.departmentId ?? null,
              status: 'INVITED',
            },
          });
      await tx.userInvitation.updateMany({
        where: { userId: saved.id, acceptedAt: null, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      await tx.userInvitation.create({
        data: {
          organizationId: auth.organizationId,
          userId: saved.id,
          invitedById: auth.userId,
          tokenHash,
          expiresAt: new Date(Date.now() + INVITATION_TTL_DAYS * 86_400_000),
        },
      });
      if (!existing) {
        await tx.userRole.createMany({
          data: roles.map((role) => ({
            organizationId: auth.organizationId,
            userId: saved.id,
            roleId: role.id,
            assignedById: auth.userId,
          })),
          skipDuplicates: true,
        });
      }
      await this.audit.record(
        {
          organizationId: auth.organizationId,
          actorUserId: auth.userId,
          action: existing ? 'user.invitation.resent' : 'user.invited',
          resourceType: 'user',
          resourceId: saved.id,
          meta,
          metadata: { roles: roles.map((r) => r.key) },
        },
        tx,
      );
      return saved;
    });

    const [inviter, organization] = await Promise.all([
      this.prisma.user.findUniqueOrThrow({ where: { id: auth.userId }, select: { name: true } }),
      this.prisma.organization.findUniqueOrThrow({
        where: { id: auth.organizationId },
        select: { name: true },
      }),
    ]);
    this.mail.sendInBackground(
      invitationEmail({
        to: user.email,
        inviterName: inviter.name,
        organizationName: organization.name,
        url: new URL(`/invite/${token}`, this.config.WEB_APP_URL).toString(),
        expiresInDays: INVITATION_TTL_DAYS,
      }),
      'invitation',
    );
    return this.detail(auth, user.id);
  }

  async revokeSessions(
    auth: AuthContext,
    userId: string,
    meta: RequestMeta,
  ): Promise<{ revoked: number }> {
    await this.findInOrg(auth, userId);
    const revoked = await this.prisma.$transaction(async (tx) => {
      const count = await this.sessions.revokeAllForUser(userId, 'admin', tx);
      await this.audit.record(
        {
          organizationId: auth.organizationId,
          actorUserId: auth.userId,
          action: 'user.sessions.revoked',
          resourceType: 'user',
          resourceId: userId,
          meta,
          metadata: { sessionsRevoked: count },
        },
        tx,
      );
      return count;
    });
    return { revoked };
  }

  async addRole(
    auth: AuthContext,
    userId: string,
    roleId: string,
    actorPermissions: Set<PermissionKey>,
    meta: RequestMeta,
  ): Promise<UserDetail> {
    const user = await this.findInOrg(auth, userId);
    if (user.status === 'DEACTIVATED')
      throw AppException.conflict('Reactivate the employee before assigning roles.');
    const [role] = await this.refs.roles(auth.organizationId, [roleId], 'roleId');
    this.permissions.assertCanGrant(
      actorPermissions,
      role!.permissions.map((p) => p.permission.key as PermissionKey),
    );
    await this.prisma.$transaction(async (tx) => {
      await tx.userRole.upsert({
        where: { userId_roleId: { userId, roleId } },
        update: {},
        create: { organizationId: auth.organizationId, userId, roleId, assignedById: auth.userId },
      });
      await this.audit.record(
        {
          organizationId: auth.organizationId,
          actorUserId: auth.userId,
          action: 'user.role.assigned',
          resourceType: 'user',
          resourceId: userId,
          meta,
          metadata: { role: role!.key },
        },
        tx,
      );
    });
    return this.detail(auth, userId);
  }

  async removeRole(
    auth: AuthContext,
    userId: string,
    roleId: string,
    actorPermissions: Set<PermissionKey>,
    meta: RequestMeta,
  ): Promise<UserDetail> {
    await this.findInOrg(auth, userId);
    const [role] = await this.refs.roles(auth.organizationId, [roleId], 'roleId');
    // Removing a role is also limited to roles you could grant, so a lesser
    // admin cannot strip a Super Admin.
    this.permissions.assertCanGrant(
      actorPermissions,
      role!.permissions.map((p) => p.permission.key as PermissionKey),
    );
    if (role!.key === SUPER_ADMIN_ROLE)
      await this.permissions.assertNotLastSuperAdmin(auth.organizationId, userId);

    await this.prisma.$transaction(async (tx) => {
      const deleted = await tx.userRole.deleteMany({ where: { userId, roleId } });
      if (deleted.count === 0) return;
      await this.audit.record(
        {
          organizationId: auth.organizationId,
          actorUserId: auth.userId,
          action: 'user.role.removed',
          resourceType: 'user',
          resourceId: userId,
          meta,
          metadata: { role: role!.key },
        },
        tx,
      );
    });
    return this.detail(auth, userId);
  }

  private async detail(auth: AuthContext, userId: string): Promise<UserDetail> {
    const row = await this.prisma.user.findFirstOrThrow({
      where: { id: userId, organizationId: auth.organizationId },
      select: userDetailSelect,
    });
    return toUserDetail(row);
  }

  private async findInOrg(auth: AuthContext, userId: string) {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, organizationId: auth.organizationId, deletedAt: null },
      select: { id: true, status: true, passwordHash: true, workDayStart: true, workDayEnd: true },
    });
    if (!user) throw AppException.notFound('Employee not found.');
    return user;
  }

  private async resolveInviteRoles(auth: AuthContext, roleIds: string[] | undefined) {
    if (roleIds && roleIds.length > 0)
      return this.refs.roles(auth.organizationId, roleIds, 'roleIds');
    const fallback = await this.prisma.role.findUnique({
      where: { organizationId_key: { organizationId: auth.organizationId, key: DEFAULT_ROLE } },
      select: { id: true },
    });
    return fallback ? this.refs.roles(auth.organizationId, [fallback.id], 'roleIds') : [];
  }

  /** Walks up the proposed manager's chain; the employee must not appear in it. */
  private async assertNoManagerCycle(organizationId: string, userId: string, managerId: string) {
    let current: string | null = managerId;
    for (let depth = 0; current && depth < 50; depth += 1) {
      if (current === userId) {
        throw AppException.validation([
          { path: 'managerId', message: 'This would create a reporting loop' },
        ]);
      }
      const next: { managerId: string | null } | null = await this.prisma.user.findFirst({
        where: { id: current, organizationId },
        select: { managerId: true },
      });
      current = next?.managerId ?? null;
    }
  }
}
