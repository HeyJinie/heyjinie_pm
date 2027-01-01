import type { UserRef } from './people';
export interface GithubInstallationItem {
  id: string;
  installationId: string;
  accountLogin: string;
  lastSyncAt: string | null;
  lastError: string | null;
  configured: boolean;
  repositories: GithubRepositoryItem[];
}

export interface GithubRepositoryItem {
  id: string;
  fullName: string;
  defaultBranch: string | null;
  projectIds: string[];
}

export interface TicketGithubLinkItem {
  id: string;
  kind: string;
  externalId: string;
  title: string;
  url: string | null;
  state: string | null;
}

export interface IntegrationHealth {
  configured: boolean;
  installations: number;
  lastSyncAt: string | null;
  lastError: string | null;
}

export const AUTOMATION_TRIGGERS = [
  'ticket.created',
  'ticket.transitioned',
  'ticket.assigned',
  'sprint.started',
  'sprint.completed',
  'github.pr_merged',
  'ticket.due',
] as const;
export type AutomationTrigger = (typeof AUTOMATION_TRIGGERS)[number];

export interface AutomationRuleItem {
  id: string;
  projectId: string | null;
  name: string;
  description: string | null;
  trigger: string;
  conditions: unknown;
  actions: unknown;
  enabled: boolean;
  createdAt: string;
}

export interface AutomationExecutionItem {
  id: string;
  ruleId: string;
  triggerKey: string;
  status: string;
  dryRun: boolean;
  detail: unknown;
  createdAt: string;
}

export interface AiConversationItem {
  id: string;
  title: string;
  updatedAt: string;
}

export interface AiMessageItem {
  id: string;
  role: string;
  body: string;
  createdAt: string;
}

export interface AiProposalItem {
  id: string;
  kind: string;
  payload: unknown;
  status: string;
  createdAt: string;
}

export interface AiStatus {
  configured: boolean;
  dailyLimit: number;
  usedToday: number;
}

export interface OrganizationReport {
  projectCount: number;
  openTickets: number;
  doneTickets: number;
  overdueTickets: number;
  loggedMinutes: number;
}

export interface ProjectReport {
  project: { id: string; key: string; name: string };
  openTickets: number;
  doneTickets: number;
  cycleTimeHours: number | null;
  leadTimeHours: number | null;
  defects: number;
  estimateMinutes: number;
  actualMinutes: number;
}

export interface TeamReport {
  team: { id: string; name: string };
  members: {
    user: { id: string; name: string };
    assignedOpen: number;
    completed: number;
    loggedMinutes: number;
    estimateMinutes: number;
  }[];
}

export interface SprintOverviewAssignee {
  user: UserRef;
  total: number;
  done: number;
}

export interface SprintOverviewItem {
  id: string;
  name: string;
  status: 'PLANNED' | 'ACTIVE' | 'COMPLETED';
  project: { id: string; key: string; name: string };
  /** ISO dates (YYYY-MM-DD) or null when the sprint has no dates yet. */
  startDate: string | null;
  endDate: string | null;
  totalTickets: number;
  doneTickets: number;
  unassignedTickets: number;
  assignees: SprintOverviewAssignee[];
}

export interface SprintOverview {
  sprints: SprintOverviewItem[];
  totals: { sprints: number; tickets: number; doneTickets: number; unassignedTickets: number };
}
