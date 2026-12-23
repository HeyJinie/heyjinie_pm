'use client';

import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { AuditLogItem, PaginationMeta } from '@hey/shared-types';
import { apiRequest } from '@/lib/api-client';
import { toQueryString } from '@/features/people/api';

export function useAuditLogs(filters: { q?: string; page: number }) {
  return useQuery({
    queryKey: ['audit-logs', filters],
    queryFn: async () => {
      const res = await apiRequest<AuditLogItem[]>(
        `/audit-logs${toQueryString({ ...filters, pageSize: 25, sort: 'createdAt:desc' })}`,
      );
      return { items: res.data, pagination: res.meta.pagination as PaginationMeta };
    },
    placeholderData: keepPreviousData,
  });
}
