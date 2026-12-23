import type { UserRef } from './people';
import type { ProjectListItem } from './projects';
import type { TicketListItem } from './tickets';

export const MY_WORK_TABS = ['assigned', 'reported', 'watching'] as const;
export type MyWorkTab = (typeof MY_WORK_TABS)[number];

export interface WorkTicketItem extends TicketListItem {
  project: { id: string; key: string; name: string };
}

export interface DashboardActivityItem {
  id: string;
  action: string;
  summary: string;
  actor: UserRef | null;
  createdAt: string;
  ticketKey: string | null;
  projectKey: string;
}

export interface DashboardSprintProgress {
  sprintId: string;
  name: string;
  projectKey: string;
  projectName: string;
  totalTickets: number;
  doneTickets: number;
  committedPoints: string;
  completedPoints: string;
}

export interface DashboardTeamWorkloadMember {
  user: UserRef;
  openTickets: number;
}

export interface DashboardTeamWorkload {
  teamId: string;
  teamName: string;
  members: DashboardTeamWorkloadMember[];
}

export interface DashboardSummary {
  counts: {
    assigned: number;
    overdue: number;
    upcoming: number;
    activeProjects: number;
  };
  assigned: WorkTicketItem[];
  overdue: WorkTicketItem[];
  upcoming: WorkTicketItem[];
  activeProjects: ProjectListItem[];
  recentActivity: DashboardActivityItem[];
  sprintProgress: DashboardSprintProgress[];
  teamWorkload: DashboardTeamWorkload[];
}

export interface MyWorkHome {
  recentlyViewed: WorkTicketItem[];
  worklogSummary: {
    todayMinutes: number;
    weekMinutes: number;
    estimateMinutes: number;
  };
  calendar: WorkTicketItem[];
}

export interface AuditLogItem {
  id: string;
  action: string;
  resourceType: string;
  resourceId: string | null;
  actor: UserRef | null;
  requestId: string | null;
  ipAddress: string | null;
  metadata: Record<string, unknown>;
  createdAt: string;
}
