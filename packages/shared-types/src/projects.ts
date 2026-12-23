import type { RoleRef, UserRef } from './people';

export type ProjectStatus = 'PLANNING' | 'ACTIVE' | 'ON_HOLD' | 'COMPLETED' | 'ARCHIVED';
export type ProjectPriority = 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';
export type ProjectVisibility = 'PRIVATE' | 'ORGANIZATION';
export type MilestoneStatus = 'PLANNED' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';

export interface ProjectListItem {
  id: string;
  key: string;
  name: string;
  description: string | null;
  status: ProjectStatus;
  priority: ProjectPriority;
  visibility: ProjectVisibility;
  owner: UserRef;
  manager: UserRef;
  startDate: string | null;
  targetEndDate: string | null;
  memberCount: number;
  updatedAt: string;
}

export interface ProjectMemberItem extends UserRef {
  role: RoleRef;
  joinedAt: string;
}

export interface ProjectTeamItem {
  id: string;
  name: string;
}

export interface ProjectComponentItem {
  id: string;
  name: string;
  description: string | null;
  lead: UserRef | null;
}

export interface MilestoneItem {
  id: string;
  name: string;
  description: string | null;
  dueDate: string | null;
  status: MilestoneStatus;
}

export interface ProjectActivityItem {
  id: string;
  action: string;
  summary: string;
  actor: UserRef | null;
  createdAt: string;
}

export interface ProjectDetail extends ProjectListItem {
  defaultWorkflowKey: string;
  defaultIssueTypes: string[];
  archivedAt: string | null;
  createdAt: string;
  members: ProjectMemberItem[];
  teams: ProjectTeamItem[];
  components: ProjectComponentItem[];
  milestones: MilestoneItem[];
  /** Effective permissions for the caller on this project. */
  permissions: string[];
}
