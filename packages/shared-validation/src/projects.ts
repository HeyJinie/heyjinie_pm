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

export const PROJECT_STATUSES = ['PLANNING', 'ACTIVE', 'ON_HOLD', 'COMPLETED', 'ARCHIVED'] as const;
export const PROJECT_PRIORITIES = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'] as const;
export const PROJECT_VISIBILITIES = ['PRIVATE', 'ORGANIZATION'] as const;
export const MILESTONE_STATUSES = ['PLANNED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'] as const;
export const DEFAULT_ISSUE_TYPES = [
  'EPIC',
  'STORY',
  'TASK',
  'BUG',
  'SUBTASK',
  'IMPROVEMENT',
  'TECHNICAL_DEBT',
  'RESEARCH',
] as const;

/** PRD 4.3: uppercase alphanumeric, 2–10 characters. */
export const projectKeySchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9]{2,10}$/, 'Use 2–10 uppercase letters or digits, e.g. HEY');

export const PROJECT_SORT_FIELDS = [
  'name',
  'key',
  'updatedAt',
  'startDate',
  'targetEndDate',
] as const;

export const listProjectsQuerySchema = paginationQuerySchema({
  sortableFields: PROJECT_SORT_FIELDS,
  defaultSort: { field: 'updatedAt', direction: 'desc' },
}).extend({
  q: z.string().trim().max(100).optional(),
  status: z.enum(PROJECT_STATUSES).optional(),
  managerId: uuidSchema.optional(),
  includeArchived: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
});
export type ListProjectsQuery = z.output<typeof listProjectsQuerySchema>;

function endOnOrAfterStart<T extends { startDate?: string | null; targetEndDate?: string | null }>(
  value: T,
): boolean {
  if (!value.startDate || !value.targetEndDate) return true;
  return value.targetEndDate >= value.startDate;
}

export const createProjectSchema = z
  .object({
    name: z.string().trim().min(1, 'Enter a project name').max(200),
    key: projectKeySchema,
    description: optionalText(5000),
    ownerId: uuidSchema,
    managerId: uuidSchema,
    startDate: z.iso.date().nullable().optional(),
    targetEndDate: z.iso.date().nullable().optional(),
    priority: z.enum(PROJECT_PRIORITIES).default('MEDIUM'),
    status: z.enum(['PLANNING', 'ACTIVE', 'ON_HOLD', 'COMPLETED']).default('PLANNING'),
    visibility: z.enum(PROJECT_VISIBILITIES).default('PRIVATE'),
    defaultWorkflowKey: z.string().trim().min(1).max(64).default('scrum_default'),
    defaultIssueTypes: z
      .array(z.enum(DEFAULT_ISSUE_TYPES))
      .min(1)
      .default(['EPIC', 'STORY', 'TASK', 'BUG', 'SUBTASK']),
  })
  .refine(endOnOrAfterStart, {
    path: ['targetEndDate'],
    message: 'Target end date must be on or after the start date',
  });
export type CreateProjectInput = z.output<typeof createProjectSchema>;

export const updateProjectSchema = z
  .object({
    name: z.string().trim().min(1).max(200).optional(),
    description: optionalText(5000),
    ownerId: uuidSchema.optional(),
    managerId: uuidSchema.optional(),
    startDate: z.iso.date().nullable().optional(),
    targetEndDate: z.iso.date().nullable().optional(),
    priority: z.enum(PROJECT_PRIORITIES).optional(),
    status: z.enum(['PLANNING', 'ACTIVE', 'ON_HOLD', 'COMPLETED']).optional(),
    visibility: z.enum(PROJECT_VISIBILITIES).optional(),
    defaultWorkflowKey: z.string().trim().min(1).max(64).optional(),
    defaultIssueTypes: z.array(z.enum(DEFAULT_ISSUE_TYPES)).min(1).optional(),
  })
  .refine(endOnOrAfterStart, {
    path: ['targetEndDate'],
    message: 'Target end date must be on or after the start date',
  });
export type UpdateProjectInput = z.output<typeof updateProjectSchema>;

export const addProjectMemberSchema = z.object({
  userId: uuidSchema,
  roleId: uuidSchema,
});
export type AddProjectMemberInput = z.output<typeof addProjectMemberSchema>;

export const updateProjectMemberSchema = z.object({
  roleId: uuidSchema,
});
export type UpdateProjectMemberInput = z.output<typeof updateProjectMemberSchema>;

export const addProjectTeamSchema = z.object({
  teamId: uuidSchema,
});
export type AddProjectTeamInput = z.output<typeof addProjectTeamSchema>;

export const createComponentSchema = z.object({
  name: z.string().trim().min(1, 'Enter a name').max(120),
  description: optionalText(1000),
  leadUserId: uuidSchema.nullable().optional(),
});
export type CreateComponentInput = z.output<typeof createComponentSchema>;

export const updateComponentSchema = createComponentSchema.partial();
export type UpdateComponentInput = z.output<typeof updateComponentSchema>;

export const createMilestoneSchema = z.object({
  name: z.string().trim().min(1, 'Enter a name').max(200),
  description: optionalText(1000),
  dueDate: z.iso.date().nullable().optional(),
  status: z.enum(MILESTONE_STATUSES).default('PLANNED'),
});
export type CreateMilestoneInput = z.output<typeof createMilestoneSchema>;

export const updateMilestoneSchema = createMilestoneSchema.partial();
export type UpdateMilestoneInput = z.output<typeof updateMilestoneSchema>;
