import { z } from 'zod';
import { MY_WORK_TABS } from '@hey/shared-types';
import { paginationQuerySchema } from './pagination';
import { uuidSchema } from './primitives';

export const myWorkQuerySchema = paginationQuerySchema({
  sortableFields: ['updatedAt', 'dueDate', 'priority', 'ticketNumber', 'title'] as const,
  defaultSort: { field: 'updatedAt', direction: 'desc' },
}).extend({
  tab: z.enum(MY_WORK_TABS).default('assigned'),
  includeDone: z
    .enum(['true', 'false'])
    .optional()
    .transform((value) => value === 'true'),
});
export type MyWorkQuery = z.output<typeof myWorkQuerySchema>;

export const listAuditLogsQuerySchema = paginationQuerySchema({
  sortableFields: ['createdAt'] as const,
  defaultSort: { field: 'createdAt', direction: 'desc' },
}).extend({
  q: z.string().trim().max(100).optional(),
  action: z.string().trim().max(100).optional(),
  resourceType: z.string().trim().max(64).optional(),
  actorUserId: uuidSchema.optional(),
});
export type ListAuditLogsQuery = z.output<typeof listAuditLogsQuerySchema>;
