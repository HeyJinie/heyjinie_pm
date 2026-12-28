import { z } from 'zod';
import { CHAT_CHANNEL_TYPES, WORKLOG_APPROVALS } from '@hey/shared-types';
import { uuidSchema } from './primitives';

export const createWorklogSchema = z.object({
  ticketId: uuidSchema,
  startedAt: z.iso.datetime(),
  minutes: z
    .number()
    .int()
    .min(1)
    .max(24 * 60),
  description: z.string().trim().min(1).max(2000),
});
export type CreateWorklogInput = z.output<typeof createWorklogSchema>;

export const updateWorklogSchema = z.object({
  startedAt: z.iso.datetime().optional(),
  minutes: z
    .number()
    .int()
    .min(1)
    .max(24 * 60)
    .optional(),
  description: z.string().trim().min(1).max(2000).optional(),
});
export type UpdateWorklogInput = z.output<typeof updateWorklogSchema>;

export const approveWorklogSchema = z.object({
  approval: z.enum(WORKLOG_APPROVALS),
});
export type ApproveWorklogInput = z.output<typeof approveWorklogSchema>;

export const startTimerSchema = z.object({
  ticketId: uuidSchema,
});
export type StartTimerInput = z.output<typeof startTimerSchema>;

export const timesheetQuerySchema = z.object({
  from: z.iso.date(),
  to: z.iso.date(),
  userId: uuidSchema.optional(),
});
export type TimesheetQuery = z.output<typeof timesheetQuerySchema>;

export const updateNotificationPreferenceSchema = z.object({
  eventType: z.string().trim().min(1).max(64),
  channel: z.enum(['IN_APP', 'EMAIL']),
  enabled: z.boolean(),
});
export type UpdateNotificationPreferenceInput = z.output<typeof updateNotificationPreferenceSchema>;

export const openDirectChatSchema = z.object({
  userId: uuidSchema,
});
export type OpenDirectChatInput = z.output<typeof openDirectChatSchema>;

export const createChatChannelSchema = z.object({
  type: z.enum(CHAT_CHANNEL_TYPES),
  name: z.string().trim().min(1).max(120),
  projectId: uuidSchema.optional(),
  teamId: uuidSchema.optional(),
  memberIds: z.array(uuidSchema).max(100).optional(),
});
export type CreateChatChannelInput = z.output<typeof createChatChannelSchema>;

export const createChatMessageSchema = z.object({
  body: z.string().trim().min(1).max(8000),
  parentId: uuidSchema.optional(),
  ticketKey: z.string().trim().max(24).optional(),
});
export type CreateChatMessageInput = z.output<typeof createChatMessageSchema>;

export const updateChatMessageSchema = z.object({
  body: z.string().trim().min(1).max(8000),
});
export type UpdateChatMessageInput = z.output<typeof updateChatMessageSchema>;

export const searchChatQuerySchema = z.object({
  q: z.string().trim().min(1).max(100),
});
export type SearchChatQuery = z.output<typeof searchChatQuerySchema>;
