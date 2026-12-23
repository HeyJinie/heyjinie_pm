import 'server-only';
import type { ApiSuccess, AuthUser } from '@hey/shared-types';
import { cookies } from 'next/headers';
import { cache } from 'react';

const API_ORIGIN = process.env.API_ORIGIN ?? 'http://localhost:4000';

export type SessionResult =
  { status: 'authenticated'; user: AuthUser } | { status: 'anonymous' } | { status: 'unavailable' };

/**
 * Resolves the signed-in user on the server by forwarding the browser's
 * cookies to the API. The API is the only authority on who the user is.
 * Cached per request, so layouts and pages can both call it.
 */
export const getSession = cache(async (): Promise<SessionResult> => {
  const cookieHeader = (await cookies()).toString();
  if (!cookieHeader.includes('hey_session=')) return { status: 'anonymous' };

  try {
    const res = await fetch(`${API_ORIGIN}/api/v1/auth/me`, {
      headers: { Cookie: cookieHeader, Accept: 'application/json' },
      cache: 'no-store',
    });
    if (res.status === 401) return { status: 'anonymous' };
    if (!res.ok) return { status: 'unavailable' };
    const body = (await res.json()) as ApiSuccess<AuthUser>;
    return { status: 'authenticated', user: body.data };
  } catch {
    return { status: 'unavailable' };
  }
});
