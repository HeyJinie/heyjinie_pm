import { z } from 'zod';
import { AUTOMATION_TRIGGERS } from '@hey/shared-types';
import { uuidSchema } from './primitives';

export const mapProjectRepositorySchema = z.object({
  projectId: uuidSchema,
  repositoryId: uuidSchema,
});
export type MapProjectRepositoryInput = z.output<typeof mapProjectRepositorySchema>;

export const localGithubInstallSchema = z.object({
  installationId: z.string().trim().min(1).max(64),
  accountLogin: z.string().trim().min(1).max(120),
  repositories: z
    .array(
      z.object({
        githubRepoId: z.string().trim().min(1).max(64),
        fullName: z.string().trim().min(1).max(200),
        defaultBranch: z.string().trim().max(120).optional(),
      }),
    )
    .max(50)
    .default([]),
});
export type LocalGithubInstallInput = z.output<typeof localGithubInstallSchema>;

export const linkTicketGithubSchema = z.object({
  kind: z.enum(['branch', 'commit', 'pull_request']),
  externalId: z.string().trim().min(1).max(80),
  title: z.string().trim().min(1).max(300),
  url: z.string().trim().max(400).optional(),
  state: z.string().trim().max(32).optional(),
});
export type LinkTicketGithubInput = z.output<typeof linkTicketGithubSchema>;

export const createAutomationRuleSchema = z.object({
  projectId: uuidSchema.nullable().optional(),
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().max(1000).nullable().optional(),
  trigger: z.enum(AUTOMATION_TRIGGERS),
  conditions: z.array(z.record(z.string(), z.unknown())).max(20).default([]),
  actions: z.array(z.record(z.string(), z.unknown())).min(1).max(10),
  enabled: z.boolean().default(true),
});
export type CreateAutomationRuleInput = z.output<typeof createAutomationRuleSchema>;

export const updateAutomationRuleSchema = createAutomationRuleSchema.partial();
export type UpdateAutomationRuleInput = z.output<typeof updateAutomationRuleSchema>;

export const testAutomationRuleSchema = z.object({
  ticketId: uuidSchema.optional(),
  dryRun: z.boolean().default(true),
});
export type TestAutomationRuleInput = z.output<typeof testAutomationRuleSchema>;

export const aiDraftSchema = z.object({
  kind: z.enum([
    'ticket_description',
    'subtasks',
    'acceptance_criteria',
    'project_summary',
    'sprint_summary',
    'ticket_summary',
    'weekly_summary',
    'chat',
  ]),
  prompt: z.string().trim().min(1).max(4000),
  projectId: uuidSchema.optional(),
  ticketId: uuidSchema.optional(),
  sprintId: uuidSchema.optional(),
  conversationId: uuidSchema.optional(),
});
export type AiDraftInput = z.output<typeof aiDraftSchema>;

export const decideAiProposalSchema = z.object({
  accept: z.boolean(),
});
export type DecideAiProposalInput = z.output<typeof decideAiProposalSchema>;

export const reportExportQuerySchema = z.object({
  format: z.enum(['csv', 'pdf']).default('csv'),
  projectId: uuidSchema.optional(),
});
export type ReportExportQuery = z.output<typeof reportExportQuerySchema>;
