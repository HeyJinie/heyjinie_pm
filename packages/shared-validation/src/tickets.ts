import { z } from 'zod';
import { paginationQuerySchema } from './pagination';
import { uuidSchema } from './primitives';

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((value) => (value === '' ? null : value))
    .nullable()
    .optional();

export const TICKET_TYPES = [
  'EPIC',
  'STORY',
  'TASK',
  'BUG',
  'SUBTASK',
  'IMPROVEMENT',
  'TECHNICAL_DEBT',
  'RESEARCH',
] as const;
export const TICKET_PRIORITIES = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'] as const;
export const TICKET_LINK_TYPES = ['RELATES_TO', 'DUPLICATES', 'BLOCKS', 'IS_BLOCKED_BY'] as const;
export const STATUS_CATEGORIES = ['TODO', 'IN_PROGRESS', 'DONE'] as const;

export const TICKET_SORT_FIELDS = [
  'updatedAt',
  'createdAt',
  'priority',
  'dueDate',
  'ticketNumber',
  'title',
] as const;

export const listTicketsQuerySchema = paginationQuerySchema({
  sortableFields: TICKET_SORT_FIELDS,
  defaultSort: { field: 'updatedAt', direction: 'desc' },
}).extend({
  q: z.string().trim().max(100).optional(),
  statusId: uuidSchema.optional(),
  type: z.enum(TICKET_TYPES).optional(),
  priority: z.enum(TICKET_PRIORITIES).optional(),
  assigneeId: uuidSchema.optional(),
  reporterId: uuidSchema.optional(),
  labelId: uuidSchema.optional(),
});
export type ListTicketsQuery = z.output<typeof listTicketsQuerySchema>;

export const createTicketSchema = z.object({
  title: z.string().trim().min(1, 'Enter a title').max(300),
  description: optionalText(20000),
  type: z.enum(TICKET_TYPES).default('TASK'),
  priority: z.enum(TICKET_PRIORITIES).default('MEDIUM'),
  assigneeId: uuidSchema.nullable().optional(),
  parentId: uuidSchema.nullable().optional(),
  epicId: uuidSchema.nullable().optional(),
  componentId: uuidSchema.nullable().optional(),
  storyPoints: z.coerce.number().min(0).max(9999).nullable().optional(),
  estimateMinutes: z.number().int().min(0).nullable().optional(),
  dueDate: z.iso.date().nullable().optional(),
  acceptanceCriteria: optionalText(5000),
  codeReviewUrl: optionalText(500),
  blockerReason: optionalText(1000),
  labelIds: z.array(uuidSchema).max(20).optional(),
});
export type CreateTicketInput = z.output<typeof createTicketSchema>;

export const updateTicketSchema = createTicketSchema.partial();
export type UpdateTicketInput = z.output<typeof updateTicketSchema>;

export const assignTicketSchema = z.object({
  assigneeId: uuidSchema.nullable(),
});
export type AssignTicketInput = z.output<typeof assignTicketSchema>;

export const transitionTicketSchema = z.object({
  toStatusId: uuidSchema,
  blockerReason: optionalText(1000),
  acceptanceCriteria: optionalText(5000),
  codeReviewUrl: optionalText(500),
});
export type TransitionTicketInput = z.output<typeof transitionTicketSchema>;

export const createCommentSchema = z.object({
  body: z.string().trim().min(1, 'Enter a comment').max(10000),
  parentId: uuidSchema.nullable().optional(),
});
export type CreateCommentInput = z.output<typeof createCommentSchema>;

export const createLabelSchema = z.object({
  name: z.string().trim().min(1).max(50),
  color: z
    .string()
    .trim()
    .regex(/^#[0-9A-Fa-f]{6}$/)
    .default('#64748b'),
});
export type CreateLabelInput = z.output<typeof createLabelSchema>;

export const addTicketLabelSchema = z.object({
  labelId: uuidSchema,
});
export type AddTicketLabelInput = z.output<typeof addTicketLabelSchema>;

export const addWatcherSchema = z.object({
  userId: uuidSchema,
});
export type AddWatcherInput = z.output<typeof addWatcherSchema>;

export const addTicketLinkSchema = z.object({
  targetTicketId: uuidSchema,
  type: z.enum(TICKET_LINK_TYPES),
});
export type AddTicketLinkInput = z.output<typeof addTicketLinkSchema>;

export const createWorkflowStatusSchema = z.object({
  key: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z][a-z0-9_]{1,62}$/, 'Use a lowercase key such as in_progress'),
  name: z.string().trim().min(1).max(80),
  category: z.enum(STATUS_CATEGORIES),
});
export type CreateWorkflowStatusInput = z.output<typeof createWorkflowStatusSchema>;

export const updateWorkflowStatusSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  category: z.enum(STATUS_CATEGORIES).optional(),
  position: z.number().int().min(0).optional(),
  wipLimit: z.number().int().min(1).max(200).nullable().optional(),
});
export type UpdateWorkflowStatusInput = z.output<typeof updateWorkflowStatusSchema>;

export const deleteWorkflowStatusSchema = z.object({
  moveToStatusId: uuidSchema,
});
export type DeleteWorkflowStatusInput = z.output<typeof deleteWorkflowStatusSchema>;

export const createWorkflowTransitionSchema = z.object({
  fromStatusId: uuidSchema,
  toStatusId: uuidSchema,
  name: z.string().trim().min(1).max(120),
  allowedRoleKeys: z.array(z.string().trim().min(1).max(64)).max(20).default([]),
  requiredFields: z.array(z.string().trim().min(1).max(64)).max(20).default([]),
  requireAcceptanceCriteria: z.boolean().default(false),
  requireCodeReviewUrl: z.boolean().default(false),
});
export type CreateWorkflowTransitionInput = z.output<typeof createWorkflowTransitionSchema>;
