'use client';

import { useQuery } from '@tanstack/react-query';
import type { HealthReport } from '@hey/shared-types';
import { apiRequest } from '@/lib/api-client';

export const healthQueryKey = ['system', 'health'] as const;

/** Readiness report. 503 still carries a report describing what is down. */
export function useHealth() {
  return useQuery({
    queryKey: healthQueryKey,
    queryFn: async () => (await apiRequest<HealthReport>('/health', { allowStatuses: [503] })).data,
    refetchInterval: 30_000,
    retry: false,
  });
}
