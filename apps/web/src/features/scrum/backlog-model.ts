import type {
  BacklogTicketItem,
  SprintDetail,
  StatusCategory,
  TicketType,
} from '@hey/shared-types';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export interface BacklogFilters {
  q: string;
  type: string;
  epicId: string;
  labelId: string;
  assigneeId: string;
}

export interface StatusCounts {
  TODO: number;
  IN_PROGRESS: number;
  DONE: number;
}

export function formatSprintRange(startDate: string | null, endDate: string | null): string {
  const format = (value: string) => {
    const [, month, day] = value.split('-');
    if (!month || !day) return value;
    return `${Number(day)} ${MONTHS[Number(month) - 1]}`;
  };
  if (startDate && endDate) return `${format(startDate)} - ${format(endDate)}`;
  if (startDate) return format(startDate);
  if (endDate) return format(endDate);
  return '';
}

export function matchesBacklogFilters(ticket: BacklogTicketItem, filters: BacklogFilters): boolean {
  const query = filters.q.trim().toLowerCase();
  if (query && !`${ticket.key} ${ticket.title}`.toLowerCase().includes(query)) return false;
  if (filters.type && ticket.type !== filters.type) return false;
  if (filters.epicId === 'none' && ticket.epic) return false;
  if (filters.epicId && filters.epicId !== 'none' && ticket.epic?.id !== filters.epicId)
    return false;
  if (filters.labelId && !ticket.labels.some((label) => label.id === filters.labelId)) return false;
  if (filters.assigneeId === 'unassigned' && ticket.assignee) return false;
  if (
    filters.assigneeId &&
    filters.assigneeId !== 'unassigned' &&
    ticket.assignee?.id !== filters.assigneeId
  ) {
    return false;
  }
  return true;
}

export function statusCounts(tickets: BacklogTicketItem[]): StatusCounts {
  return tickets.reduce<StatusCounts>(
    (counts, ticket) => {
      counts[ticket.status.category] += 1;
      return counts;
    },
    { TODO: 0, IN_PROGRESS: 0, DONE: 0 },
  );
}

export function uniqueEpics(
  tickets: BacklogTicketItem[],
): { id: string; key: string; title: string }[] {
  const map = new Map<string, { id: string; key: string; title: string }>();
  for (const ticket of tickets) {
    if (ticket.epic) map.set(ticket.epic.id, ticket.epic);
  }
  return [...map.values()].sort((left, right) => left.key.localeCompare(right.key));
}

export function sortOpenSprints(sprints: SprintDetail[]): SprintDetail[] {
  return [...sprints].sort((left, right) => {
    if (left.status === right.status) return left.name.localeCompare(right.name);
    return left.status === 'ACTIVE' ? -1 : 1;
  });
}

export const MODE_LABEL: Record<StatusCategory, string> = {
  TODO: 'TO DO',
  IN_PROGRESS: 'IN PROGRESS',
  DONE: 'DONE',
};

export const TYPE_MARK: Record<TicketType, string> = {
  EPIC: 'E',
  STORY: 'S',
  TASK: 'T',
  BUG: 'B',
  SUBTASK: 'U',
  IMPROVEMENT: 'I',
  TECHNICAL_DEBT: 'D',
  RESEARCH: 'R',
};
