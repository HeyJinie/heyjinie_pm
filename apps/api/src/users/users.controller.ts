import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { CreatedAccount, PermissionKey, UserDetail, UserListItem } from '@hey/shared-types';
import {
  AVATAR_MAX_BYTES,
  assignRoleSchema,
  createAccountSchema,
  inviteUserSchema,
  listUsersQuerySchema,
  updateUserSchema,
  updateMyProfileSchema,
  updateUserStatusSchema,
  type CreateAccountInput,
  type InviteUserInput,
  type ListUsersQuery,
  type UpdateUserInput,
  type UpdateMyProfileInput,
  type UpdateUserStatusInput,
} from '@hey/shared-validation';
import type { Response } from 'express';
import { memoryStorage } from 'multer';
import { CurrentAuth, type AuthContext, type AuthenticatedRequest } from '../auth/auth-context';
import { RawResponse } from '../common/http/response-envelope.interceptor';
import type { Paginated } from '../common/http/paginated';
import { requestMeta } from '../common/http/request-context';
import { ZodValidationPipe } from '../common/validation/zod-validation.pipe';
import { CurrentPermissions } from '../permissions/current-permissions';
import { RequirePermissions } from '../permissions/permissions.guard';
import { TwoFactorService } from '../auth/two-factor.service';
import { ProfileService } from './profile.service';
import { UsersService } from './users.service';

const uuid = new ParseUUIDPipe();

@ApiTags('users')
@Controller('users')
export class UsersController {
  constructor(
    private readonly users: UsersService,
    private readonly profile: ProfileService,
    private readonly twoFactor: TwoFactorService,
  ) {}

  @Get()
  @RequirePermissions('users.read')
  @ApiOperation({ summary: 'Employee directory with search, filters and pagination' })
  list(
    @CurrentAuth() auth: AuthContext,
    @Query(new ZodValidationPipe(listUsersQuerySchema)) query: ListUsersQuery,
  ): Promise<Paginated<UserListItem>> {
    return this.users.list(auth, query);
  }

  @Post()
  @RequirePermissions('users.create')
  @ApiOperation({ summary: 'Create an employee account and return a temporary password once' })
  create(
    @CurrentAuth() auth: AuthContext,
    @CurrentPermissions() permissions: Set<PermissionKey>,
    @Body(new ZodValidationPipe(createAccountSchema)) body: CreateAccountInput,
    @Req() req: AuthenticatedRequest,
  ): Promise<CreatedAccount> {
    return this.users.createAccount(auth, body, permissions, requestMeta(req));
  }

  @Post('invitations')
  @RequirePermissions('users.create')
  @ApiOperation({ summary: 'Invite an employee by email (or re-send a pending invitation)' })
  invite(
    @CurrentAuth() auth: AuthContext,
    @CurrentPermissions() permissions: Set<PermissionKey>,
    @Body(new ZodValidationPipe(inviteUserSchema)) body: InviteUserInput,
    @Req() req: AuthenticatedRequest,
  ): Promise<UserDetail> {
    return this.users.invite(auth, body, permissions, requestMeta(req));
  }

  // ----- Own profile (P1-09). Declared before ':id' so "me" is not parsed as an ID. -----

  @Get('me')
  @ApiOperation({ summary: 'Your own full profile' })
  me(@CurrentAuth() auth: AuthContext): Promise<UserDetail> {
    return this.profile.get(auth);
  }

  @Patch('me')
  @ApiOperation({ summary: 'Edit your own name, timezone, working hours and skills' })
  updateMe(
    @CurrentAuth() auth: AuthContext,
    @Body(new ZodValidationPipe(updateMyProfileSchema)) body: UpdateMyProfileInput,
    @Req() req: AuthenticatedRequest,
  ): Promise<UserDetail> {
    return this.profile.update(auth, body, requestMeta(req));
  }

  @Post('me/avatar')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Upload your profile photo (PNG, JPEG or WebP, up to 2 MB)' })
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      // Hard stop slightly above the limit; the service returns the friendly error.
      limits: { fileSize: AVATAR_MAX_BYTES + 1, files: 1 },
    }),
  )
  uploadAvatar(
    @CurrentAuth() auth: AuthContext,
    @UploadedFile() file: Express.Multer.File | undefined,
    @Req() req: AuthenticatedRequest,
  ): Promise<UserDetail> {
    return this.profile.setAvatar(auth, file, requestMeta(req));
  }

  @Delete('me/avatar')
  @ApiOperation({ summary: 'Remove your profile photo' })
  removeAvatar(
    @CurrentAuth() auth: AuthContext,
    @Req() req: AuthenticatedRequest,
  ): Promise<UserDetail> {
    return this.profile.removeAvatar(auth, requestMeta(req));
  }

  @Get(':id/avatar')
  @RawResponse()
  @ApiOperation({ summary: "A colleague's photo: redirects to a short-lived signed URL" })
  async avatar(
    @CurrentAuth() auth: AuthContext,
    @Param('id', uuid) id: string,
    @Res() res: Response,
  ): Promise<void> {
    const url = await this.profile.avatarUrl(auth, id);
    // Private: the redirect target is a per-user signed URL valid for 60 s.
    res.setHeader('Cache-Control', 'private, max-age=45');
    res.redirect(HttpStatus.FOUND, url);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Employee profile (own profile, or users.read)' })
  get(
    @CurrentAuth() auth: AuthContext,
    @CurrentPermissions() permissions: Set<PermissionKey>,
    @Param('id', uuid) id: string,
  ): Promise<UserDetail> {
    return this.users.get(auth, id, permissions);
  }

  @Patch(':id')
  @RequirePermissions('users.update')
  @ApiOperation({ summary: 'Edit an employee profile' })
  update(
    @CurrentAuth() auth: AuthContext,
    @Param('id', uuid) id: string,
    @Body(new ZodValidationPipe(updateUserSchema)) body: UpdateUserInput,
    @Req() req: AuthenticatedRequest,
  ): Promise<UserDetail> {
    return this.users.update(auth, id, body, requestMeta(req));
  }

  @Patch(':id/status')
  @RequirePermissions('users.deactivate')
  @ApiOperation({ summary: 'Deactivate or reactivate an employee' })
  setStatus(
    @CurrentAuth() auth: AuthContext,
    @Param('id', uuid) id: string,
    @Body(new ZodValidationPipe(updateUserStatusSchema)) body: UpdateUserStatusInput,
    @Req() req: AuthenticatedRequest,
  ): Promise<UserDetail> {
    return this.users.setStatus(auth, id, body, requestMeta(req));
  }

  @Post(':id/temporary-password')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('users.update')
  @ApiOperation({ summary: 'Issue a new temporary password the admin can share' })
  issueTemporaryPassword(
    @CurrentAuth() auth: AuthContext,
    @Param('id', uuid) id: string,
    @Req() req: AuthenticatedRequest,
  ): Promise<{ temporaryPassword: string }> {
    return this.users.issueTemporaryPassword(auth, id, requestMeta(req));
  }

  @Post(':id/2fa/reset')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('users.deactivate')
  @ApiOperation({ summary: "Turn off an employee's two-step sign-in (lost phone)" })
  async resetTwoFactor(
    @CurrentAuth() auth: AuthContext,
    @Param('id', uuid) id: string,
    @Req() req: AuthenticatedRequest,
  ): Promise<{ twoFactorEnabled: false }> {
    await this.twoFactor.adminReset(auth, id, requestMeta(req));
    return { twoFactorEnabled: false };
  }

  @Post(':id/sessions/revoke')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('users.deactivate')
  @ApiOperation({ summary: 'Sign an employee out of all devices (admin revocation, PRD 4.1)' })
  revokeSessions(
    @CurrentAuth() auth: AuthContext,
    @Param('id', uuid) id: string,
    @Req() req: AuthenticatedRequest,
  ): Promise<{ revoked: number }> {
    return this.users.revokeSessions(auth, id, requestMeta(req));
  }

  @Post(':id/roles')
  @RequirePermissions('roles.manage')
  @ApiOperation({ summary: 'Assign an organization role' })
  addRole(
    @CurrentAuth() auth: AuthContext,
    @CurrentPermissions() permissions: Set<PermissionKey>,
    @Param('id', uuid) id: string,
    @Body(new ZodValidationPipe(assignRoleSchema)) body: { roleId: string },
    @Req() req: AuthenticatedRequest,
  ): Promise<UserDetail> {
    return this.users.addRole(auth, id, body.roleId, permissions, requestMeta(req));
  }

  @Delete(':id/roles/:roleId')
  @RequirePermissions('roles.manage')
  @ApiOperation({ summary: 'Remove an organization role' })
  removeRole(
    @CurrentAuth() auth: AuthContext,
    @CurrentPermissions() permissions: Set<PermissionKey>,
    @Param('id', uuid) id: string,
    @Param('roleId', uuid) roleId: string,
    @Req() req: AuthenticatedRequest,
  ): Promise<UserDetail> {
    return this.users.removeRole(auth, id, roleId, permissions, requestMeta(req));
  }
}
