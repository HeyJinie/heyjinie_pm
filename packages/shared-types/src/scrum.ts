import type { UserRef } from './people';
import type {
  LabelItem,
  TicketListItem,
  WorkflowStatusItem,
  WorkflowTransitionItem,
} from './tickets';

export const SPRINT_STATUSES = ['PLANNED', 'ACTIVE', 'COMPLETED'] as const;
export type SprintStatus = (typeof SPRINT_STATUSES)[number];

export const INCOMPLETE_SPRINT_ACTIONS = ['backlog', 'next_sprint'] as const;
export type IncompleteSprintAction = (typeof INCOMPLETE_SPRINT_ACTIONS)[number];

export interface BacklogTicketItem extends TicketListItem {
  storyPoints: string | null;
  estimateMinutes: number | null;
  backlogRank: number;
  epic: { id: string; key: string; title: string } | null;
}

export interface BoardTicketItem extends TicketListItem {
  availableTransitions: WorkflowTransitionItem[];
}

export interface BoardColumn {
  status: WorkflowStatusItem;
  tickets: BoardTicketItem[];
  wipLimit: number | null;
  overWip: boolean;
}

export const BOARD_SWIMLANES = ['none', 'assignee', 'epic'] as const;
export type BoardSwimlane = (typeof BOARD_SWIMLANES)[number];

export interface BoardSwimlaneGroup {
  id: string;
  name: string;
  columns: BoardColumn[];
}

export interface BoardDetail {
  project: { id: string; key: string; name: string };
  columns: BoardColumn[];
  swimlane: BoardSwimlane;
  swimlanes: BoardSwimlaneGroup[];
  labels: LabelItem[];
  assignees: UserRef[];
  permissions: string[];
  transitions: WorkflowTransitionItem[];
}

export interface BacklogProjectSummary {
  id: string;
  key: string;
  name: string;
  backlogCount: number;
  activeSprint: { id: string; name: string } | null;
}

export interface SprintListItem {
  id: string;
  project: { id: string; key: string; name: string };
  name: string;
  goal: string | null;
  status: SprintStatus;
  startDate: string | null;
  endDate: string | null;
  ticketCount: number;
  committedPoints: string;
  committedMinutes: number;
  createdAt: string;
}

export interface SprintCapacityMember {
  user: UserRef;
  workingDays: number[];
  minutesPerDay: number;
  availableMinutes: number;
}

export interface SprintCapacity {
  workingDayCount: number;
  nominalMinutes: number;
  capacityMinutes: number;
  overridden: boolean;
  committedMinutes: number;
  committedPoints: string;
  overCapacity: boolean;
  assumptions: string[];
  members: SprintCapacityMember[];
}

export interface SprintScopeEventItem {
  id: string;
  type: 'ADDED' | 'REMOVED';
  ticket: { id: string; key: string; title: string };
  actor: UserRef | null;
  createdAt: string;
}

export interface SprintMetrics {
  committedPoints: string;
  completedPoints: string;
  committedMinutes: number;
  completedMinutes: number;
  completedTicketCount: number;
  incompleteTicketCount: number;
  capturedAt: string;
}

export interface SprintDetail extends SprintListItem {
  createdBy: UserRef;
  startedBy: UserRef | null;
  completedBy: UserRef | null;
  startedAt: string | null;
  completedAt: string | null;
  tickets: BacklogTicketItem[];
  capacity: SprintCapacity;
  scopeEvents: SprintScopeEventItem[];
  metrics: SprintMetrics | null;
  summary: string | null;
  permissions: string[];
}
