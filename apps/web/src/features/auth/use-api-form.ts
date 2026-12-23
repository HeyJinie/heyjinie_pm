'use client';

import { useState } from 'react';
import type { FieldValues, Path, UseFormSetError } from 'react-hook-form';
import { ApiError } from '@/lib/api-client';

/**
 * Maps API errors onto a react-hook-form: field-level validation details go
 * to their fields, everything else becomes a form-level message.
 */
export function useApiFormErrors<T extends FieldValues>(
  setError: UseFormSetError<T>,
  fields: readonly Path<T>[],
) {
  const [formError, setFormError] = useState<string | null>(null);

  function handle(error: unknown) {
    if (error instanceof ApiError) {
      let unmatched = error.details.length === 0;
      for (const detail of error.details) {
        if ((fields as readonly string[]).includes(detail.path)) {
          setError(detail.path as Path<T>, { message: detail.message });
        } else {
          unmatched = true;
        }
      }
      setFormError(unmatched ? error.message : null);
      return;
    }
    setFormError('Could not reach the server. Check your connection and try again.');
  }

  return { formError, setFormError, handleApiError: handle };
}
