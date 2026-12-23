import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { PermissionKey } from '@hey/shared-types';
import type { PermissionRequest } from './permissions.guard';

/** The caller's permission set, resolved by PermissionsGuard for this request. */
export const CurrentPermissions = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): Set<PermissionKey> =>
    ctx.switchToHttp().getRequest<PermissionRequest>().permissions ?? new Set(),
);
