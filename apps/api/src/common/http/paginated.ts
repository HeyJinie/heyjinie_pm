import type { PaginationMeta } from '@hey/shared-types';

/**
 * Return this from a controller for collection endpoints. The response
 * interceptor moves `items` into `data` and the pagination into `meta`.
 */
export class Paginated<T> {
  readonly pagination: PaginationMeta;

  constructor(
    readonly items: T[],
    params: { page: number; pageSize: number; totalItems: number },
  ) {
    this.pagination = {
      page: params.page,
      pageSize: params.pageSize,
      totalItems: params.totalItems,
      totalPages: params.totalItems === 0 ? 0 : Math.ceil(params.totalItems / params.pageSize),
    };
  }
}
