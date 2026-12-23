/**
 * API envelope contract shared by the API and the web app.
 * See docs/api/conventions.md.
 */

export const ERROR_CODES = {
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  BAD_REQUEST: 'BAD_REQUEST',
  UNAUTHENTICATED: 'UNAUTHENTICATED',
  FORBIDDEN: 'FORBIDDEN',
  NOT_FOUND: 'NOT_FOUND',
  CONFLICT: 'CONFLICT',
  RATE_LIMITED: 'RATE_LIMITED',
  PAYLOAD_TOO_LARGE: 'PAYLOAD_TOO_LARGE',
  SERVICE_UNAVAILABLE: 'SERVICE_UNAVAILABLE',
  INTERNAL_ERROR: 'INTERNAL_ERROR',
} as const;

export type ErrorCode = (typeof ERROR_CODES)[keyof typeof ERROR_CODES];

export interface PaginationMeta {
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
}

export interface ResponseMeta {
  requestId: string;
  pagination?: PaginationMeta;
}

export interface ApiSuccess<T> {
  data: T;
  meta: ResponseMeta;
}

export interface ApiErrorDetail {
  /** Dot-separated path of the offending field, e.g. "assignee.id". Empty for form-level errors. */
  path: string;
  message: string;
  code?: string;
}

export interface ApiErrorBody {
  code: ErrorCode;
  message: string;
  details: ApiErrorDetail[];
  requestId: string;
}

export interface ApiErrorResponse {
  error: ApiErrorBody;
}

export type SortDirection = 'asc' | 'desc';

export interface SortSpec<TField extends string = string> {
  field: TField;
  direction: SortDirection;
}
