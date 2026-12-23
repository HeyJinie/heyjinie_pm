/**
 * Schemas for self-service profile (P1-09), saved filters and bulk edit
 * (P1-39) and ticket templates (P1-41).
 */
import { z } from 'zod';
import { timeOfDaySchema, workingDaysSchema } from './people';
import { timezoneSchema, uuidSchema } from './primitives';
import { TICKET_PRIORITIES, TICKET_TYPES } from './tickets';

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((value) => (value === '' ? null : value))
    .nullable()
    .optional();

// ----- P1-09: own profile -----

/**
 * Fields employees may change on their own profile. Designation, department,
 * manager, employment type and roles stay with administrators.
 */
export const updateMyProfileSchema = z
  .object({
    name: z.string().trim().min(1, 'Enter your name').max(200).optional(),
    timezone: timezoneSchema.optional(),
    workingDays: workingDaysSchema.optional(),
    workDayStart: timeOfDaySchema.nullable().optional(),
    workDayEnd: timeOfDaySchema.nullable().optional(),
    skills: z.array(z.string().trim().min(1).max(40)).max(30).optional(),
  })
  .strict()
  .refine((v) => !v.workDayStart || !v.workDayEnd || v.workDayEnd > v.workDayStart, {
    path: ['workDayEnd'],
    message: 'End time must be after start time',
  });
export type UpdateMyProfileInput = z.output<typeof updateMyProfileSchema>;

export const AVATAR_MAX_BYTES = 2 * 1024 * 1024;
export const AVATAR_MIME_TYPES = ['image/png', 'image/jpeg', 'image/webp'] as const;

// ----- P1-39: saved filters -----

/** The subset of ticket-list query keys a saved filter may store (no paging). */
export const savedFilterQuerySchema = z
  .object({
    q: z.string().trim().max(100).optional(),
    statusId: uuidSchema.optional(),
    type: z.enum(TICKET_TYPES).optional(),
    priority: z.enum(TICKET_PRIORITIES).optional(),
    assigneeId: uuidSchema.optional(),
    reporterId: uuidSchema.optional(),
    labelId: uuidSchema.optional(),
    sort: z
      .string()
      .regex(/^[a-zA-Z]+:(asc|desc)$/)
      .optional(),
  })
  .strict();
export type SavedFilterQuery = z.output<typeof savedFilterQuerySchema>;

export const saveFilterSchema = z.object({
  name: z.string().trim().min(1, 'Name the filter').max(80),
  query: savedFilterQuerySchema,
  isShared: z.boolean().default(false),
});
export type SaveFilterInput = z.output<typeof saveFilterSchema>;

export const updateSavedFilterSchema = saveFilterSchema.partial();
export type UpdateSavedFilterInput = z.output<typeof updateSavedFilterSchema>;

// ----- P1-39: bulk edit -----

export const BULK_EDIT_MAX_TICKETS = 100;

export const bulkEditTicketsSchema = z
  .object({
    ticketIds: z
      .array(uuidSchema)
      .min(1, 'Select at least one ticket')
      .max(BULK_EDIT_MAX_TICKETS, `Select at most ${BULK_EDIT_MAX_TICKETS} tickets`)
      .refine((ids) => new Set(ids).size === ids.length, 'Each ticket can appear once'),
    changes: z
      .object({
        /** null unassigns. */
        assigneeId: uuidSchema.nullable().optional(),
        priority: z.enum(TICKET_PRIORITIES).optional(),
        dueDate: z.iso.date().nullable().optional(),
        /** Moves through the workflow, so transition rules apply per ticket. */
        statusId: uuidSchema.optional(),
        addLabelId: uuidSchema.optional(),
      })
      .strict()
      .refine((c) => Object.values(c).some((v) => v !== undefined), 'Choose at least one change'),
  })
  .strict();
export type BulkEditTicketsInput = z.output<typeof bulkEditTicketsSchema>;

// ----- P1-41: ticket templates -----

export const saveTicketTemplateSchema = z.object({
  name: z.string().trim().min(1, 'Name the template').max(80),
  description: optionalText(300),
  type: z.enum(TICKET_TYPES).default('TASK'),
  priority: z.enum(TICKET_PRIORITIES).default('MEDIUM'),
  titlePrefix: optionalText(80),
  body: optionalText(20000),
  acceptanceCriteria: optionalText(5000),
  /** Integer minutes (PRD 1.3). */
  estimateMinutes: z.number().int().min(0).max(100_000).nullable().optional(),
  storyPoints: z.number().min(0).max(9999).nullable().optional(),
  labelIds: z.array(uuidSchema).max(20).default([]),
  isActive: z.boolean().default(true),
});
export type SaveTicketTemplateInput = z.output<typeof saveTicketTemplateSchema>;

export const updateTicketTemplateSchema = saveTicketTemplateSchema.partial();
export type UpdateTicketTemplateInput = z.output<typeof updateTicketTemplateSchema>;
