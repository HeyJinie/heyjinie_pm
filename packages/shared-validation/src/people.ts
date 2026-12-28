import { PERMISSION_KEYS, type PermissionKey } from '@hey/shared-types';
import { z } from 'zod';
import { paginationQuerySchema } from './pagination';
import { emailSchema, timezoneSchema, uuidSchema } from './primitives';

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((value) => (value === '' ? null : value))
    .nullable()
    .optional();

/** "HH:MM", 24-hour. */
export const timeOfDaySchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use 24-hour HH:MM, e.g. 09:00');

/** ISO weekdays 1 (Mon) to 7 (Sun), unique, sorted. */
export const workingDaysSchema = z
  .array(z.number().int().min(1).max(7))
  .max(7)
  .refine((days) => new Set(days).size === days.length, 'Each day can appear once')
  .transform((days) => [...days].sort((a, b) => a - b));

function endAfterStart<T extends { workDayStart?: string | null; workDayEnd?: string | null }>(
  value: T,
): boolean {
  if (!value.workDayStart || !value.workDayEnd) return true;
  return value.workDayEnd > value.workDayStart;
}

// ----- Users -----

export const USER_SORT_FIELDS = ['name', 'email', 'createdAt', 'lastLoginAt'] as const;

export const listUsersQuerySchema = paginationQuerySchema({
  sortableFields: USER_SORT_FIELDS,
  defaultSort: { field: 'name', direction: 'asc' },
}).extend({
  q: z.string().trim().max(100).optional(),
  status: z.enum(['INVITED', 'ACTIVE', 'DEACTIVATED']).optional(),
  departmentId: uuidSchema.optional(),
  teamId: uuidSchema.optional(),
  roleId: uuidSchema.optional(),
});
export type ListUsersQuery = z.output<typeof listUsersQuerySchema>;

export const inviteUserSchema = z.object({
  email: emailSchema,
  name: z.string().trim().min(1, 'Enter a name').max(200),
  designation: optionalText(120),
  departmentId: uuidSchema.nullable().optional(),
  /** Role IDs. Defaults to the Employee role when empty. */
  roleIds: z.array(uuidSchema).max(10).optional(),
});
export type InviteUserInput = z.output<typeof inviteUserSchema>;

/** Admin creates an account and shares a temporary password. Same fields as invite. */
export const createAccountSchema = inviteUserSchema;
export type CreateAccountInput = InviteUserInput;

export const updateUserSchema = z
  .object({
    name: z.string().trim().min(1).max(200).optional(),
    designation: optionalText(120),
    departmentId: uuidSchema.nullable().optional(),
    managerId: uuidSchema.nullable().optional(),
    timezone: timezoneSchema.optional(),
    employmentType: z
      .enum(['FULL_TIME', 'PART_TIME', 'CONTRACTOR', 'INTERN'])
      .nullable()
      .optional(),
    joinedOn: z.iso.date().nullable().optional(),
    workingDays: workingDaysSchema.optional(),
    workDayStart: timeOfDaySchema.nullable().optional(),
    workDayEnd: timeOfDaySchema.nullable().optional(),
    skills: z.array(z.string().trim().min(1).max(40)).max(30).optional(),
  })
  .refine(endAfterStart, { path: ['workDayEnd'], message: 'End time must be after start time' });
export type UpdateUserInput = z.output<typeof updateUserSchema>;

export const updateUserStatusSchema = z.object({
  status: z.enum(['ACTIVE', 'DEACTIVATED']),
});
export type UpdateUserStatusInput = z.output<typeof updateUserStatusSchema>;

export const assignRoleSchema = z.object({ roleId: uuidSchema });

// ----- Departments -----

export const createDepartmentSchema = z.object({
  name: z.string().trim().min(1, 'Enter a name').max(120),
  description: optionalText(1000),
  headUserId: uuidSchema.nullable().optional(),
});
export type CreateDepartmentInput = z.output<typeof createDepartmentSchema>;

export const updateDepartmentSchema = createDepartmentSchema.partial().extend({
  isActive: z.boolean().optional(),
});
export type UpdateDepartmentInput = z.output<typeof updateDepartmentSchema>;

export const listDepartmentsQuerySchema = z.object({
  includeInactive: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
});

// ----- Teams -----

export const createTeamSchema = z.object({
  name: z.string().trim().min(1, 'Enter a name').max(120),
  description: optionalText(1000),
  leadUserId: uuidSchema.nullable().optional(),
  /** Integer minutes per week (PRD 1.3: no floats for durations). */
  capacityMinutesPerWeek: z
    .number()
    .int()
    .min(0)
    .max(100 * 60 * 168)
    .nullable()
    .optional(),
});
export type CreateTeamInput = z.output<typeof createTeamSchema>;

export const updateTeamSchema = createTeamSchema.partial().extend({
  isActive: z.boolean().optional(),
});
export type UpdateTeamInput = z.output<typeof updateTeamSchema>;

export const addTeamMemberSchema = z.object({
  userId: uuidSchema,
  teamRole: optionalText(80),
});
export type AddTeamMemberInput = z.output<typeof addTeamMemberSchema>;

// ----- Roles -----

const roleKeySchema = z
  .string()
  .trim()
  .min(2)
  .max(64)
  .regex(/^[a-z][a-z0-9_]*$/, 'Use lowercase letters, numbers and underscores');

export const createRoleSchema = z.object({
  key: roleKeySchema,
  name: z.string().trim().min(1, 'Enter a name').max(120),
  description: optionalText(500),
  permissions: z.array(z.enum(PERMISSION_KEYS as [PermissionKey, ...PermissionKey[]])).default([]),
});
export type CreateRoleInput = z.output<typeof createRoleSchema>;

export const updateRoleSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  description: optionalText(500),
});
export type UpdateRoleInput = z.output<typeof updateRoleSchema>;

export const setRolePermissionsSchema = z.object({
  permissions: z.array(z.enum(PERMISSION_KEYS as [PermissionKey, ...PermissionKey[]])),
});
export type SetRolePermissionsInput = z.output<typeof setRolePermissionsSchema>;

// ----- Organization -----

export const updateOrganizationSchema = z
  .object({
    name: z.string().trim().min(1).max(200).optional(),
    timezone: timezoneSchema.optional(),
    locale: z
      .string()
      .regex(/^[a-z]{2}(-[A-Z]{2})?$/, 'Use a locale like en or en-GB')
      .optional(),
    workingDays: workingDaysSchema.optional(),
    workDayStart: timeOfDaySchema.optional(),
    workDayEnd: timeOfDaySchema.optional(),
    dateFormat: z.enum(['DD MMM YYYY', 'DD/MM/YYYY', 'MM/DD/YYYY', 'YYYY-MM-DD']).optional(),
  })
  .refine(endAfterStart, { path: ['workDayEnd'], message: 'End time must be after start time' });
export type UpdateOrganizationInput = z.output<typeof updateOrganizationSchema>;
