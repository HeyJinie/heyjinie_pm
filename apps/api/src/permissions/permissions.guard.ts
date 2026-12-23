import { Injectable, SetMetadata, type CanActivate, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { PermissionKey } from '@hey/shared-types';
import type { AuthenticatedRequest } from '../auth/auth-context';
import { AppException } from '../common/http/app-exception';
import { PermissionsService } from './permissions.service';

const REQUIRED_PERMISSIONS = 'hey:required-permissions';

/** The caller must hold every listed organization-level permission. */
export const RequirePermissions = (...keys: PermissionKey[]) =>
  SetMetadata(REQUIRED_PERMISSIONS, keys);

export type PermissionRequest = AuthenticatedRequest & { permissions?: Set<PermissionKey> };

/**
 * Global guard, after AuthGuard and CsrfGuard. Resolves the caller's
 * permissions once per request (stored on the request for services to reuse)
 * and enforces @RequirePermissions. Resource-level checks, such as project
 * membership, happen in services.
 */
@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly permissions: PermissionsService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (context.getType() !== 'http') return true;
    const req = context.switchToHttp().getRequest<PermissionRequest>();
    if (!req.auth) return true; // Public route.

    req.permissions ??= await this.permissions.forUser(req.auth);

    const required = this.reflector.getAllAndOverride<PermissionKey[] | undefined>(
      REQUIRED_PERMISSIONS,
      [context.getHandler(), context.getClass()],
    );
    if (required?.some((key) => !req.permissions!.has(key))) throw AppException.forbidden();
    return true;
  }
}
