import type { TicketPriority, TicketType } from '@hey/shared-types';

export const TICKET_TYPE_LABEL: Record<TicketType, string> = {
  EPIC: 'Epic',
  STORY: 'Story',
  TASK: 'Task',
  BUG: 'Bug',
  SUBTASK: 'Subtask',
  IMPROVEMENT: 'Improvement',
  TECHNICAL_DEBT: 'Technical debt',
  RESEARCH: 'Research',
};

export const TICKET_PRIORITY_LABEL: Record<TicketPriority, string> = {
  CRITICAL: 'Critical',
  HIGH: 'High',
  MEDIUM: 'Medium',
  LOW: 'Low',
};
