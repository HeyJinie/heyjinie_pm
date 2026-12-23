'use client';

import type { UseQueryResult } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { ApiError } from '@/lib/api-client';
import { ErrorState, LoadingRows, NotFoundState, PermissionDeniedState } from './states';

/**
 * Renders the PRD 5.5 states for a query (loading, permission denied, not
 * found, error with retry) and calls `children` with the data otherwise.
 */
export function QueryState<T>({
  query,
  children,
  loadingRows = 5,
}: {
  query: UseQueryResult<T>;
  children: (data: T) => ReactNode;
  loadingRows?: number;
}) {
  if (query.isPending) return <LoadingRows rows={loadingRows} />;
  if (query.isError) {
    const error = query.error;
    if (error instanceof ApiError && error.isForbidden) return <PermissionDeniedState />;
    if (error instanceof ApiError && error.isNotFound) return <NotFoundState />;
    return (
      <ErrorState
        description={error instanceof ApiError ? error.message : undefined}
        requestId={error instanceof ApiError ? error.requestId : undefined}
        onRetry={() => void query.refetch()}
      />
    );
  }
  return <>{children(query.data)}</>;
}

/** Message for a failed mutation, for inline alerts. */
export function mutationErrorMessage(error: unknown): string | null {
  if (!error) return null;
  if (error instanceof ApiError) {
    const details = error.details.map((d) => d.message).filter(Boolean);
    return details.length > 0 && error.code === 'VALIDATION_ERROR'
      ? `${error.message} ${details.join('. ')}`
      : error.message;
  }
  return 'Could not reach the server. Try again.';
}
