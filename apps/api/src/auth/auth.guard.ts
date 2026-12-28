import { Inject, Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Response } from 'express';
import { AppException } from '../common/http/app-exception';
import { APP_CONFIG, type AppConfig } from '../config/config.module';
import { IS_PUBLIC, type AuthenticatedRequest } from './auth-context';
import { clearAuthCookies } from './cookies';
import { SessionService } from './session.service';

/**
 * Global guard: every route requires a valid session unless marked @Public().
 * Deny-by-default means a forgotten decorator fails closed.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly sessions: SessionService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (context.getType() !== 'http') return true;
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const http = context.switchToHttp();
    const req = http.getRequest<AuthenticatedRequest>();
    const cookies = req.cookies as Record<string, unknown> | undefined;
    const token = cookies?.[this.config.SESSION_COOKIE_NAME];

    const auth = typeof token === 'string' ? await this.sessions.validate(token) : null;
    if (!auth) {
      if (token !== undefined) clearAuthCookies(http.getResponse<Response>(), this.config);
      throw AppException.unauthenticated();
    }

    req.auth = auth;
    if (auth.mustChangePassword && !allowsPasswordChange(req.method, req.path)) {
      throw AppException.forbidden('Change your password before continuing.');
    }
    return true;
  }
}

function allowsPasswordChange(method: string, path: string): boolean {
  const route = path.replace(/\/+$/, '');
  if (method === 'GET' && route.endsWith('/auth/me')) return true;
  if (method === 'POST' && route.endsWith('/auth/logout')) return true;
  if (method === 'POST' && route.endsWith('/auth/change-password')) return true;
  return false;
}
