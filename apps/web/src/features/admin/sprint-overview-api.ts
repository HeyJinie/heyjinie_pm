'use client';

import { useQuery } from '@tanstack/react-query';
import type { SprintOverview } from '@hey/shared-types';
import { apiRequest } from '@/lib/api-client';

export function useSprintOverview() {
  return useQuery({
    queryKey: ['sprint-overview'],
    queryFn: async () => (await apiRequest<SprintOverview>('/reports/sprints')).data,
    refetchInterval: 60_000,
  });
}
