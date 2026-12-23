'use client';

import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { MyWorkHome, MyWorkTab, PaginationMeta, WorkTicketItem } from '@hey/shared-types';
import { apiRequest } from '@/lib/api-client';
import { toQueryString } from '@/features/people/api';

export function useMyWork(tab: MyWorkTab, page: number) {
  return useQuery({
    queryKey: ['my-work', tab, page],
    queryFn: async () => {
      const res = await apiRequest<WorkTicketItem[]>(
        `/my-work${toQueryString({ tab, page, pageSize: 25, sort: 'updatedAt:desc' })}`,
      );
      return { items: res.data, pagination: res.meta.pagination as PaginationMeta };
    },
    placeholderData: keepPreviousData,
  });
}

export function useMyWorkHome() {
  return useQuery({
    queryKey: ['my-work', 'home'],
    queryFn: async () => (await apiRequest<MyWorkHome>('/my-work/home')).data,
  });
}
