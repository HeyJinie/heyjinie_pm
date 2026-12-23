import {
  CSRF_COOKIE,
  CSRF_HEADER,
  ERROR_CODES,
  type ApiErrorBody,
  type ApiSuccess,
  type ErrorCode,
  type ResponseMeta,
} from '@hey/shared-types';

/** Error thrown for any non-2xx API response, carrying the envelope fields. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: ErrorCode,
    message: string,
    readonly details: ApiErrorBody['details'] = [],
    readonly requestId?: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }

  get isUnauthenticated(): boolean {
    return this.code === ERROR_CODES.UNAUTHENTICATED;
  }

  get isForbidden(): boolean {
    return this.code === ERROR_CODES.FORBIDDEN;
  }

  get isNotFound(): boolean {
    return this.code === ERROR_CODES.NOT_FOUND;
  }
}

export interface ApiResult<T> {
  status: number;
  data: T;
  meta: ResponseMeta;
}

function isErrorEnvelope(body: unknown): body is { error: ApiErrorBody } {
  return typeof body === 'object' && body !== null && 'error' in body;
}

function isSuccessEnvelope<T>(body: unknown): body is ApiSuccess<T> {
  return typeof body === 'object' && body !== null && 'data' in body && 'meta' in body;
}

/**
 * Parses a fetch Response into the envelope. `allowStatuses` lets callers
 * accept specific non-2xx statuses whose body is still a success envelope,
 * e.g. 503 from the health endpoint.
 */
export async function parseApiResponse<T>(
  response: Response,
  allowStatuses: readonly number[] = [],
): Promise<ApiResult<T>> {
  if (response.status === 204) {
    return {
      status: 204,
      data: undefined as T,
      meta: { requestId: response.headers.get('x-request-id') ?? '' },
    };
  }

  let body: unknown;
  try {
    body = await response.json();
  } catch {
    body = undefined;
  }

  if ((response.ok || allowStatuses.includes(response.status)) && isSuccessEnvelope<T>(body)) {
    return { status: response.status, data: body.data, meta: body.meta };
  }

  if (isErrorEnvelope(body)) {
    const { code, message, details, requestId } = body.error;
    throw new ApiError(response.status, code, message, details, requestId);
  }

  throw new ApiError(
    response.status,
    response.status >= 500 ? ERROR_CODES.SERVICE_UNAVAILABLE : ERROR_CODES.BAD_REQUEST,
    response.status >= 500
      ? 'The server is not responding. Please try again shortly.'
      : 'Unexpected response from the server.',
  );
}

export interface RequestOptions extends Omit<RequestInit, 'body'> {
  body?: unknown;
  allowStatuses?: readonly number[];
}

/**
 * Typed client for same-origin `/api/v1` calls. Cookies are sent automatically;
 * authorization is always decided by the server, never by this client.
 */
export async function apiRequest<T>(
  path: string,
  options: RequestOptions = {},
): Promise<ApiResult<T>> {
  const { body, allowStatuses, headers, ...init } = options;
  const method = (init.method ?? 'GET').toUpperCase();
  const csrf = SAFE_METHODS.has(method) ? null : await csrfToken();
  const response = await fetch(`/api/v1${path}`, {
    credentials: 'same-origin',
    ...init,
    method,
    headers: {
      Accept: 'application/json',
      ...(body !== undefined && !(body instanceof FormData)
        ? { 'Content-Type': 'application/json' }
        : {}),
      ...(csrf ? { [CSRF_HEADER]: csrf } : {}),
      ...headers,
    },
    body: body === undefined ? undefined : body instanceof FormData ? body : JSON.stringify(body),
  });
  return parseApiResponse<T>(response, allowStatuses);
}

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

export function readCookie(cookieString: string, name: string): string | null {
  for (const part of cookieString.split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key === name) return decodeURIComponent(rest.join('='));
  }
  return null;
}

/**
 * CSRF token for state-changing requests (double-submit, ADR 002). The API
 * sets the readable cookie on sign-in and on GET /auth/me; if it is missing
 * (e.g. cleared), fetching /auth/me restores it for a signed-in user.
 */
async function csrfToken(): Promise<string | null> {
  if (typeof document === 'undefined') return null;
  const existing = readCookie(document.cookie, CSRF_COOKIE);
  if (existing) return existing;
  await fetch('/api/v1/auth/me', { credentials: 'same-origin' }).catch(() => undefined);
  return readCookie(document.cookie, CSRF_COOKIE);
}
