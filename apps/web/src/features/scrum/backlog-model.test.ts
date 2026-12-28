import { describe, expect, it } from 'vitest';
import type { BacklogTicketItem, WorkflowStatusItem } from '@hey/shared-types';
import {
  formatSprintRange,
  matchesBacklogFilters,
  statusCounts,
  uniqueEpics,
} from './backlog-model';

const status = (category: WorkflowStatusItem['category']): WorkflowStatusItem => ({
  id: category,
  key: category.toLowerCase(),
  name: category,
  category,
  position: 0,
  isInitial: category === 'TODO',
});

const ticket = (id: string, extras: Partial<BacklogTicketItem> = {}): BacklogTicketItem =>
  ({
    id,
    key: `HEY-${id}`,
    ticketNumber: Number(id),
    title: `Ticket ${id}`,
    type: 'TASK',
    priority: 'MEDIUM',
    status: status('TODO'),
    reporter: { id: 'u1', name: 'Ada', email: 'ada@example.test', avatarUrl: null },
    assignee: null,
    dueDate: null,
    labels: [],
    updatedAt: '2026-12-24T00:00:00.000Z',
    storyPoints: null,
    estimateMinutes: null,
    backlogRank: 1000,
    epic: null,
    ...extras,
  }) as BacklogTicketItem;

describe('formatSprintRange', () => {
  it('formats a Jira-style sprint date range', () => {
    expect(formatSprintRange('2026-02-07', '2026-02-21')).toBe('7 Feb - 21 Feb');
  });
});

describe('matchesBacklogFilters', () => {
  it('filters by key, type, epic and assignee', () => {
    const item = ticket('102', {
      title: 'Fix sign-in redirect',
      type: 'BUG',
      epic: { id: 'e1', key: 'HEY-90', title: 'Auth' },
      assignee: { id: 'u2', name: 'Dev', email: 'dev@example.test', avatarUrl: null },
    });
    expect(
      matchesBacklogFilters(item, {
        q: 'hey-102',
        type: 'BUG',
        epicId: 'e1',
        labelId: '',
        assigneeId: 'u2',
      }),
    ).toBe(true);
    expect(
      matchesBacklogFilters(item, {
        q: '',
        type: 'TASK',
        epicId: '',
        labelId: '',
        assigneeId: '',
      }),
    ).toBe(false);
  });
});

describe('statusCounts', () => {
  it('counts tickets by To Do, In Progress and Done', () => {
    expect(
      statusCounts([
        ticket('101'),
        ticket('102', { status: status('IN_PROGRESS') }),
        ticket('103', { status: status('DONE') }),
      ]),
    ).toEqual({ TODO: 1, IN_PROGRESS: 1, DONE: 1 });
  });
});

describe('uniqueEpics', () => {
  it('returns each epic once', () => {
    const epic = { id: 'e1', key: 'HEY-90', title: 'Auth' };
    expect(uniqueEpics([ticket('101', { epic }), ticket('102', { epic })])).toEqual([epic]);
  });
});
