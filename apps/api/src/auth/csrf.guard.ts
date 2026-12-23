import { Inject, Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common';
import { CSRF_HEADER } from '@hey/shared-types';
import { AppException } from '../common/http/app-exception';
import { APP_CONFIG, type AppConfig } from '../config/config.module';
import type { AuthenticatedRequest } from './auth-context';
import { csrfTokenFor, safeEqual } from './tokens';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Double-submit CSRF check for authenticated, state-changing requests. Runs
 * after AuthGuard. The expected token is derived from the session ID, so it
 * cannot be forged without the server secret. Public routes (login, reset)
 * carry their own credentials and are covered by SameSite=Lax.
 */
@Injectable()
export class CsrfGuard implements CanActivate {
  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  canActivate(context: ExecutionContext): boolean {
    if (context.getType() !== 'http') return true;
    const req = context.switchToHttp().getRequest<AuthenticatedRequest>();
    if (SAFE_METHODS.has(req.method) || !req.auth) return true;

    const header = req.headers[CSRF_HEADER];
    const expected = csrfTokenFor(req.auth.sessionId, this.config.SESSION_SECRET);
    if (typeof header !== 'string' || !safeEqual(header, expected)) {
      throw AppException.forbidden(
        'Your session could not be verified. Refresh the page and try again.',
      );
    }
    return true;
  }
}
