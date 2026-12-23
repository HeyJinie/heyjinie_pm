import type { ProjectPriority, ProjectStatus } from '@hey/shared-types';

export const PROJECT_STATUS_LABEL: Record<ProjectStatus, string> = {
  PLANNING: 'Planning',
  ACTIVE: 'Active',
  ON_HOLD: 'On hold',
  COMPLETED: 'Completed',
  ARCHIVED: 'Archived',
};

export const PROJECT_STATUS_VARIANT: Record<
  ProjectStatus,
  'secondary' | 'success' | 'warning' | 'outline' | 'destructive'
> = {
  PLANNING: 'secondary',
  ACTIVE: 'success',
  ON_HOLD: 'warning',
  COMPLETED: 'outline',
  ARCHIVED: 'destructive',
};

export const PROJECT_PRIORITY_LABEL: Record<ProjectPriority, string> = {
  CRITICAL: 'Critical',
  HIGH: 'High',
  MEDIUM: 'Medium',
  LOW: 'Low',
};
