import { z } from 'zod';
import { BOARD_SWIMLANES, INCOMPLETE_SPRINT_ACTIONS, SPRINT_STATUSES } from '@hey/shared-types';
import { TICKET_PRIORITIES, TICKET_TYPES } from './tickets';
import { uuidSchema } from './primitives';

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((value) => (value === '' ? null : value))
    .nullable()
    .optional();

export const listBoardQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  type: z.enum(TICKET_TYPES).optional(),
  priority: z.enum(TICKET_PRIORITIES).optional(),
  assigneeId: uuidSchema.optional(),
  labelId: uuidSchema.optional(),
  swimlane: z.enum(BOARD_SWIMLANES).optional(),
});
export type ListBoardQuery = z.output<typeof listBoardQuerySchema>;

export const listBacklogQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  type: z.enum(TICKET_TYPES).optional(),
  priority: z.enum(TICKET_PRIORITIES).optional(),
  assigneeId: uuidSchema.optional(),
  epicId: uuidSchema.optional(),
  includeDone: z
    .enum(['true', 'false'])
    .optional()
    .transform((value) => value === 'true'),
});
export type ListBacklogQuery = z.output<typeof listBacklogQuerySchema>;

export const reorderBacklogSchema = z.object({
  ticketIds: z.array(uuidSchema).min(1).max(500),
});
export type ReorderBacklogInput = z.output<typeof reorderBacklogSchema>;

export const moveBacklogTicketsSchema = z.object({
  ticketIds: z.array(uuidSchema).min(1).max(100),
  sprintId: uuidSchema,
});
export type MoveBacklogTicketsInput = z.output<typeof moveBacklogTicketsSchema>;

export const createSprintSchema = z
  .object({
    name: z.string().trim().min(1, 'Enter a sprint name').max(120),
    goal: optionalText(2000),
    startDate: z.iso.date().nullable().optional(),
    endDate: z.iso.date().nullable().optional(),
    capacityMinutes: z.number().int().min(0).nullable().optional(),
  })
  .refine((value) => !value.startDate || !value.endDate || value.startDate <= value.endDate, {
    message: 'End date must be on or after the start date',
    path: ['endDate'],
  });
export type CreateSprintInput = z.output<typeof createSprintSchema>;

export const updateSprintSchema = z
  .object({
    name: z.string().trim().min(1).max(120).optional(),
    goal: optionalText(2000),
    startDate: z.iso.date().nullable().optional(),
    endDate: z.iso.date().nullable().optional(),
    capacityMinutes: z.number().int().min(0).nullable().optional(),
  })
  .refine((value) => !value.startDate || !value.endDate || value.startDate <= value.endDate, {
    message: 'End date must be on or after the start date',
    path: ['endDate'],
  });
export type UpdateSprintInput = z.output<typeof updateSprintSchema>;

export const listSprintsQuerySchema = z.object({
  status: z.enum(SPRINT_STATUSES).optional(),
});
export type ListSprintsQuery = z.output<typeof listSprintsQuerySchema>;

export const addSprintTicketsSchema = z.object({
  ticketIds: z.array(uuidSchema).min(1).max(100),
});
export type AddSprintTicketsInput = z.output<typeof addSprintTicketsSchema>;

export const reorderSprintTicketsSchema = z.object({
  ticketIds: z.array(uuidSchema).min(1).max(500),
});
export type ReorderSprintTicketsInput = z.output<typeof reorderSprintTicketsSchema>;

export const completeSprintSchema = z
  .object({
    incompleteAction: z.enum(INCOMPLETE_SPRINT_ACTIONS),
    nextSprintId: uuidSchema.optional(),
  })
  .refine((value) => value.incompleteAction !== 'next_sprint' || Boolean(value.nextSprintId), {
    message: 'Choose the planned sprint that should receive incomplete tickets',
    path: ['nextSprintId'],
  });
export type CompleteSprintInput = z.output<typeof completeSprintSchema>;
