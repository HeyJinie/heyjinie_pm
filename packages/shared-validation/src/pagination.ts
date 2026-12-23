import { z } from 'zod';
import type { SortSpec } from '@hey/shared-types';

export const DEFAULT_PAGE_SIZE = 25;
export const MAX_PAGE_SIZE = 100;

/**
 * Builds a query schema for paginated, sortable collection endpoints.
 *
 * `sort` uses the `field:direction` form from the PRD, e.g. `updatedAt:desc`.
 * Only fields in `sortableFields` are accepted, so clients cannot sort by
 * arbitrary (possibly unindexed or sensitive) columns.
 */
export function paginationQuerySchema<const TField extends string>(options: {
  sortableFields: readonly [TField, ...TField[]];
  defaultSort: SortSpec<TField>;
}) {
  const fields = new Set<string>(options.sortableFields);

  return z.object({
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).default(DEFAULT_PAGE_SIZE),
    sort: z
      .string()
      .optional()
      .transform((value, ctx): SortSpec<TField> => {
        if (value === undefined || value === '') return options.defaultSort;
        const [field, direction = 'asc', ...rest] = value.split(':');
        if (rest.length > 0 || !field || !fields.has(field)) {
          ctx.addIssue({
            code: 'custom',
            message: `Sort field must be one of: ${options.sortableFields.join(', ')}`,
          });
          return z.NEVER;
        }
        if (direction !== 'asc' && direction !== 'desc') {
          ctx.addIssue({ code: 'custom', message: 'Sort direction must be asc or desc' });
          return z.NEVER;
        }
        return { field: field as TField, direction };
      }),
  });
}

export type PaginationQuery<TField extends string> = {
  page: number;
  pageSize: number;
  sort: SortSpec<TField>;
};

/** Converts page/pageSize into Prisma-style skip/take. */
export function toSkipTake(query: { page: number; pageSize: number }): {
  skip: number;
  take: number;
} {
  return { skip: (query.page - 1) * query.pageSize, take: query.pageSize };
}
