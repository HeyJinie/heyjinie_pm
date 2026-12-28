import { createParamDecorator, SetMetadata, type ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import { AppException } from '../common/http/app-exception';

/**
 * Identity resolved by AuthGuard from the session cookie. This, not anything
 * in the request body or query, is the source of truth for who is calling.
 */
export interface AuthContext {
  userId: string;
  organizationId: string;
  sessionId: string;
  mustChangePassword: boolean;
}

export type AuthenticatedRequest = Request & { id?: unknown; auth?: AuthContext };

export const IS_PUBLIC = 'hey:is-public';

/** Opt a route out of authentication (and CSRF). */
export const Public = () => SetMetadata(IS_PUBLIC, true);

/** Injects the caller's AuthContext into a handler parameter. */
export const CurrentAuth = createParamDecorator((_: unknown, ctx: ExecutionContext) => {
  const req = ctx.switchToHttp().getRequest<AuthenticatedRequest>();
  if (!req.auth) throw AppException.unauthenticated(); // Guard misconfiguration safety net.
  return req.auth;
});
