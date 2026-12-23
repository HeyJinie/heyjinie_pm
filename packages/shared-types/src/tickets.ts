import type { UserRef } from './people';

export type StatusCategory = 'TODO' | 'IN_PROGRESS' | 'DONE';
export type TicketType =
  'EPIC' | 'STORY' | 'TASK' | 'BUG' | 'SUBTASK' | 'IMPROVEMENT' | 'TECHNICAL_DEBT' | 'RESEARCH';
export type TicketPriority = 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';
export type TicketLinkType = 'RELATES_TO' | 'DUPLICATES' | 'BLOCKS' | 'IS_BLOCKED_BY';

export interface WorkflowStatusItem {
  id: string;
  key: string;
  name: string;
  category: StatusCategory;
  position: number;
  isInitial: boolean;
  wipLimit?: number | null;
}

export interface WorkflowTransitionItem {
  id: string;
  name: string;
  fromStatusId: string;
  toStatusId: string;
  allowedRoleKeys: string[];
  requiredFields: string[];
  requireAcceptanceCriteria: boolean;
  requireCodeReviewUrl: boolean;
}

export interface WorkflowDetail {
  id: string;
  key: string;
  name: string;
  statuses: WorkflowStatusItem[];
  transitions: WorkflowTransitionItem[];
}

export interface LabelItem {
  id: string;
  name: string;
  color: string;
}

export interface TicketListItem {
  id: string;
  key: string;
  ticketNumber: number;
  title: string;
  type: TicketType;
  priority: TicketPriority;
  status: WorkflowStatusItem;
  reporter: UserRef;
  assignee: UserRef | null;
  dueDate: string | null;
  labels: LabelItem[];
  updatedAt: string;
}

export interface TicketLinkItem {
  id: string;
  type: TicketLinkType;
  ticket: { id: string; key: string; title: string };
}

export interface TicketCommentItem {
  id: string;
  body: string;
  author: UserRef;
  parentId: string | null;
  mentions: UserRef[];
  createdAt: string;
  updatedAt: string;
}

export interface TicketAttachmentItem {
  id: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  uploadedBy: UserRef;
  createdAt: string;
}

export interface TicketActivityItem {
  id: string;
  action: string;
  summary: string;
  actor: UserRef | null;
  createdAt: string;
}

export interface TicketStatusHistoryItem {
  id: string;
  fromStatus: WorkflowStatusItem | null;
  toStatus: WorkflowStatusItem;
  actor: UserRef | null;
  createdAt: string;
}

export interface TicketDetail extends TicketListItem {
  project: { id: string; key: string; name: string };
  description: string | null;
  parent: { id: string; key: string; title: string } | null;
  epic: { id: string; key: string; title: string } | null;
  component: { id: string; name: string } | null;
  storyPoints: string | null;
  estimateMinutes: number | null;
  acceptanceCriteria: string | null;
  codeReviewUrl: string | null;
  blockerReason: string | null;
  watchers: UserRef[];
  links: TicketLinkItem[];
  children: { id: string; key: string; title: string }[];
  availableTransitions: WorkflowTransitionItem[];
  permissions: string[];
  createdAt: string;
}

export const DEFAULT_WORKFLOW_KEY = 'scrum_default';

export const DEFAULT_WORKFLOW_STATUSES: readonly {
  key: string;
  name: string;
  category: StatusCategory;
  isInitial?: boolean;
}[] = [
  { key: 'backlog', name: 'Backlog', category: 'TODO', isInitial: true },
  { key: 'todo', name: 'To Do', category: 'TODO' },
  { key: 'in_progress', name: 'In Progress', category: 'IN_PROGRESS' },
  { key: 'code_review', name: 'Code Review', category: 'IN_PROGRESS' },
  { key: 'qa_testing', name: 'QA Testing', category: 'IN_PROGRESS' },
  { key: 'blocked', name: 'Blocked', category: 'IN_PROGRESS' },
  { key: 'on_hold', name: 'On Hold', category: 'IN_PROGRESS' },
  { key: 'reopened', name: 'Reopened', category: 'TODO' },
  { key: 'done', name: 'Done', category: 'DONE' },
  { key: 'cancelled', name: 'Cancelled', category: 'DONE' },
];

export const DEFAULT_WORKFLOW_TRANSITIONS: readonly {
  from: string;
  to: string;
  name: string;
  allowedRoleKeys?: readonly string[];
  requiredFields?: readonly string[];
  requireAcceptanceCriteria?: boolean;
  requireCodeReviewUrl?: boolean;
}[] = [
  { from: 'backlog', to: 'todo', name: 'Ready for work' },
  { from: 'backlog', to: 'cancelled', name: 'Cancel' },
  { from: 'todo', to: 'in_progress', name: 'Start work' },
  { from: 'todo', to: 'backlog', name: 'Return to backlog' },
  { from: 'todo', to: 'cancelled', name: 'Cancel' },
  { from: 'in_progress', to: 'code_review', name: 'Send to review' },
  { from: 'in_progress', to: 'blocked', name: 'Mark blocked', requiredFields: ['blockerReason'] },
  { from: 'in_progress', to: 'on_hold', name: 'Put on hold' },
  { from: 'in_progress', to: 'todo', name: 'Stop work' },
  {
    from: 'code_review',
    to: 'qa_testing',
    name: 'Send to QA',
    requireCodeReviewUrl: true,
  },
  { from: 'code_review', to: 'in_progress', name: 'Return to development' },
  {
    from: 'qa_testing',
    to: 'done',
    name: 'Accept',
    allowedRoleKeys: ['qa_engineer', 'project_manager', 'org_admin', 'super_admin'],
    requireAcceptanceCriteria: true,
  },
  { from: 'qa_testing', to: 'in_progress', name: 'Fail QA' },
  { from: 'qa_testing', to: 'reopened', name: 'Reopen' },
  { from: 'blocked', to: 'in_progress', name: 'Unblock' },
  { from: 'on_hold', to: 'in_progress', name: 'Resume' },
  { from: 'reopened', to: 'in_progress', name: 'Start work' },
  { from: 'reopened', to: 'todo', name: 'Queue' },
  { from: 'done', to: 'reopened', name: 'Reopen' },
  { from: 'cancelled', to: 'reopened', name: 'Reopen' },
];
