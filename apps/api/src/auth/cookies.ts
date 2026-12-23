import { CSRF_COOKIE } from '@hey/shared-types';
import type { CookieOptions, Response } from 'express';
import type { AppConfig } from '../config/config.module';
import { csrfTokenFor } from './tokens';

function baseOptions(config: AppConfig): CookieOptions {
  return { sameSite: 'lax', secure: config.COOKIE_SECURE, path: '/' };
}

/** Session cookie (HttpOnly) plus the readable CSRF cookie bound to the session. */
export function setAuthCookies(
  res: Response,
  config: AppConfig,
  session: { token: string; sessionId: string; expiresAt: Date },
): void {
  const maxAge = session.expiresAt.getTime() - Date.now();
  res.cookie(config.SESSION_COOKIE_NAME, session.token, {
    ...baseOptions(config),
    httpOnly: true,
    maxAge,
  });
  setCsrfCookie(res, config, session.sessionId, maxAge);
}

export function setCsrfCookie(
  res: Response,
  config: AppConfig,
  sessionId: string,
  maxAge?: number,
): void {
  res.cookie(CSRF_COOKIE, csrfTokenFor(sessionId, config.SESSION_SECRET), {
    ...baseOptions(config),
    httpOnly: false, // The web client reads it and echoes it in X-CSRF-Token.
    maxAge: maxAge ?? config.SESSION_TTL_HOURS * 60 * 60 * 1000,
  });
}

export function clearAuthCookies(res: Response, config: AppConfig): void {
  res.clearCookie(config.SESSION_COOKIE_NAME, { ...baseOptions(config), httpOnly: true });
  res.clearCookie(CSRF_COOKIE, baseOptions(config));
}
