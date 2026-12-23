'use client';

import { useQuery } from '@tanstack/react-query';
import type { DashboardSummary } from '@hey/shared-types';
import { apiRequest } from '@/lib/api-client';

export function useDashboard() {
  return useQuery({
    queryKey: ['dashboard'],
    queryFn: async () => (await apiRequest<DashboardSummary>('/dashboard')).data,
  });
}
