import type {
  BoardColumn,
  BoardTicketItem,
  StatusCategory,
  WorkflowStatusItem,
  WorkflowTransitionItem,
} from '@hey/shared-types';

export const BOARD_MODES: readonly {
  category: StatusCategory;
  name: string;
}[] = [
  { category: 'TODO', name: 'TO DO' },
  { category: 'IN_PROGRESS', name: 'IN PROGRESS' },
  { category: 'DONE', name: 'DONE' },
];

const PREFERRED_STATUS_KEYS: Record<StatusCategory, readonly string[]> = {
  TODO: ['todo', 'reopened', 'backlog'],
  IN_PROGRESS: ['in_progress', 'code_review', 'qa_testing', 'blocked', 'on_hold'],
  DONE: ['done', 'cancelled'],
};

export interface BoardModeColumn {
  category: StatusCategory;
  name: string;
  tickets: BoardTicketItem[];
}

export function statusesById(columns: BoardColumn[]): Map<string, WorkflowStatusItem> {
  return new Map(columns.map((column) => [column.status.id, column.status]));
}

export function groupTicketsByMode(columns: BoardColumn[]): BoardModeColumn[] {
  const tickets = columns.flatMap((column) => column.tickets);
  return BOARD_MODES.map((mode) => ({
    ...mode,
    tickets: tickets.filter((ticket) => ticket.status.category === mode.category),
  }));
}

export function findModePath(
  fromStatusId: string,
  target: StatusCategory,
  statuses: Map<string, WorkflowStatusItem>,
  transitions: WorkflowTransitionItem[],
): WorkflowTransitionItem[] | null {
  const start = statuses.get(fromStatusId);
  if (!start) return null;
  if (start.category === target) return [];

  const outgoing = new Map<string, WorkflowTransitionItem[]>();
  for (const transition of transitions) {
    const list = outgoing.get(transition.fromStatusId) ?? [];
    list.push(transition);
    outgoing.set(transition.fromStatusId, list);
  }

  const queue: { statusId: string; path: WorkflowTransitionItem[] }[] = [
    { statusId: fromStatusId, path: [] },
  ];
  const seen = new Set<string>([fromStatusId]);
  const matches: WorkflowTransitionItem[][] = [];
  let bestLength = Number.POSITIVE_INFINITY;

  while (queue.length > 0) {
    const current = queue.shift()!;
    if (current.path.length >= bestLength) continue;
    for (const transition of outgoing.get(current.statusId) ?? []) {
      const nextStatus = statuses.get(transition.toStatusId);
      if (!nextStatus) continue;
      const path = [...current.path, transition];
      if (nextStatus.category === target) {
        if (path.length < bestLength) {
          bestLength = path.length;
          matches.length = 0;
        }
        if (path.length === bestLength) matches.push(path);
        continue;
      }
      if (seen.has(transition.toStatusId)) continue;
      seen.add(transition.toStatusId);
      queue.push({ statusId: transition.toStatusId, path });
    }
  }

  if (matches.length === 0) return null;
  const preferred = PREFERRED_STATUS_KEYS[target];
  matches.sort((left, right) => {
    const leftKey = statuses.get(left[left.length - 1]!.toStatusId)?.key ?? '';
    const rightKey = statuses.get(right[right.length - 1]!.toStatusId)?.key ?? '';
    const leftRank = preferred.indexOf(leftKey);
    const rightRank = preferred.indexOf(rightKey);
    return (leftRank === -1 ? 99 : leftRank) - (rightRank === -1 ? 99 : rightRank);
  });
  return matches[0] ?? null;
}
