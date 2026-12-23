import type { z } from 'zod';
import type { ApiErrorDetail } from '@hey/shared-types';

/** Flattens Zod issues into the API error-detail shape. */
export function zodIssuesToDetails(error: z.ZodError): ApiErrorDetail[] {
  return error.issues.map((issue) => ({
    path: issue.path.map(String).join('.'),
    message: issue.message,
    code: issue.code,
  }));
}
