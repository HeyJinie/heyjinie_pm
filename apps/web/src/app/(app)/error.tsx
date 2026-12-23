'use client';

import { ErrorState } from '@/components/states/states';

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <ErrorState
      title="This page failed to load"
      description="An unexpected error occurred. You can try again."
      requestId={error.digest}
      onRetry={reset}
    />
  );
}
