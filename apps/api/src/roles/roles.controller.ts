import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Put, Req } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { PermissionItem, PermissionKey, RoleItem } from '@hey/shared-types';
import {
  createRoleSchema,
  setRolePermissionsSchema,
  updateRoleSchema,
  type CreateRoleInput,
  type SetRolePermissionsInput,
  type UpdateRoleInput,
} from '@hey/shared-validation';
import { CurrentAuth, type AuthContext, type AuthenticatedRequest } from '../auth/auth-context';
import { requestMeta } from '../common/http/request-context';
import { ZodValidationPipe } from '../common/validation/zod-validation.pipe';
import { CurrentPermissions } from '../permissions/current-permissions';
import { RequirePermissions } from '../permissions/permissions.guard';
import { RolesService } from './roles.service';

const uuid = new ParseUUIDPipe();

@ApiTags('roles')
@Controller()
export class RolesController {
  constructor(private readonly roles: RolesService) {}

  @Get('permissions')
  @RequirePermissions('roles.manage')
  @ApiOperation({ summary: 'Permission catalogue' })
  permissions(): PermissionItem[] {
    return this.roles.catalogue();
  }

  @Get('roles')
  @RequirePermissions('users.read')
  @ApiOperation({ summary: 'Roles with their permissions and member counts' })
  list(@CurrentAuth() auth: AuthContext): Promise<RoleItem[]> {
    return this.roles.list(auth);
  }

  @Post('roles')
  @RequirePermissions('roles.manage')
  @ApiOperation({ summary: 'Create a custom role' })
  create(
    @CurrentAuth() auth: AuthContext,
    @CurrentPermissions() actor: Set<PermissionKey>,
    @Body(new ZodValidationPipe(createRoleSchema)) body: CreateRoleInput,
    @Req() req: AuthenticatedRequest,
  ): Promise<RoleItem> {
    return this.roles.create(auth, body, actor, requestMeta(req));
  }

  @Patch('roles/:id')
  @RequirePermissions('roles.manage')
  @ApiOperation({ summary: 'Rename or describe a role (system roles: description only)' })
  update(
    @CurrentAuth() auth: AuthContext,
    @Param('id', uuid) id: string,
    @Body(new ZodValidationPipe(updateRoleSchema)) body: UpdateRoleInput,
    @Req() req: AuthenticatedRequest,
  ): Promise<RoleItem> {
    return this.roles.update(auth, id, body, requestMeta(req));
  }

  @Put('roles/:id/permissions')
  @RequirePermissions('roles.manage')
  @ApiOperation({ summary: "Replace a role's permissions" })
  setPermissions(
    @CurrentAuth() auth: AuthContext,
    @CurrentPermissions() actor: Set<PermissionKey>,
    @Param('id', uuid) id: string,
    @Body(new ZodValidationPipe(setRolePermissionsSchema)) body: SetRolePermissionsInput,
    @Req() req: AuthenticatedRequest,
  ): Promise<RoleItem> {
    return this.roles.setPermissions(auth, id, body, actor, requestMeta(req));
  }
}
