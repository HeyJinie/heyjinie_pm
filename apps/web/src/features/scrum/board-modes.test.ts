import { describe, expect, it } from 'vitest';
import type { BoardColumn, WorkflowStatusItem, WorkflowTransitionItem } from '@hey/shared-types';
import { findModePath, groupTicketsByMode, laneOf, statusesById } from './board-modes';

const status = (
  id: string,
  key: string,
  category: WorkflowStatusItem['category'],
): WorkflowStatusItem => ({
  id,
  key,
  name: key,
  category,
  position: 0,
  isInitial: key === 'backlog',
});

const ticket = (id: string, statusItem: WorkflowStatusItem) =>
  ({
    id,
    key: `HEY-${id}`,
    ticketNumber: Number(id),
    title: `Ticket ${id}`,
    type: 'TASK',
    priority: 'MEDIUM',
    status: statusItem,
    reporter: { id: 'u1', name: 'Ada', email: 'ada@example.test', avatarUrl: null },
    assignee: null,
    dueDate: null,
    labels: [],
    updatedAt: '2026-12-24T00:00:00.000Z',
    availableTransitions: [],
  }) as BoardColumn['tickets'][number];

describe('groupTicketsByMode', () => {
  it('puts workflow statuses into To Do, In Progress, QA and Completed', () => {
    const backlog = status('s1', 'backlog', 'TODO');
    const review = status('s2', 'code_review', 'IN_PROGRESS');
    const qa = status('s5', 'qa_testing', 'IN_PROGRESS');
    const done = status('s3', 'done', 'DONE');
    const columns: BoardColumn[] = [
      { status: backlog, tickets: [ticket('101', backlog)], wipLimit: null, overWip: false },
      { status: review, tickets: [ticket('102', review)], wipLimit: null, overWip: false },
      {
        status: qa,
        tickets: [ticket('104', qa), ticket('105', qa)],
        wipLimit: null,
        overWip: false,
      },
      { status: done, tickets: [ticket('103', done)], wipLimit: null, overWip: false },
    ];
    expect(
      groupTicketsByMode(columns).map((column) => [column.name, column.tickets.length]),
    ).toEqual([
      ['TO DO', 1],
      ['IN PROGRESS', 1],
      ['QA', 2],
      ['COMPLETED', 1],
    ]);
  });

  it('treats only the QA Testing status as the QA lane', () => {
    expect(laneOf(status('a', 'qa_testing', 'IN_PROGRESS'))).toBe('QA');
    expect(laneOf(status('b', 'in_progress', 'IN_PROGRESS'))).toBe('IN_PROGRESS');
    expect(laneOf(status('c', 'done', 'DONE'))).toBe('DONE');
  });
});

describe('findModePath', () => {
  const backlog = status('s1', 'backlog', 'TODO');
  const todo = status('s2', 'todo', 'TODO');
  const progress = status('s3', 'in_progress', 'IN_PROGRESS');
  const done = status('s4', 'done', 'DONE');
  const columns: BoardColumn[] = [backlog, todo, progress, done].map((item) => ({
    status: item,
    tickets: [],
    wipLimit: null,
    overWip: false,
  }));
  const transitions: WorkflowTransitionItem[] = [
    {
      id: 't1',
      name: 'Ready',
      fromStatusId: 's1',
      toStatusId: 's2',
      allowedRoleKeys: [],
      requiredFields: [],
      requireAcceptanceCriteria: false,
      requireCodeReviewUrl: false,
    },
    {
      id: 't2',
      name: 'Start',
      fromStatusId: 's2',
      toStatusId: 's3',
      allowedRoleKeys: [],
      requiredFields: [],
      requireAcceptanceCriteria: false,
      requireCodeReviewUrl: false,
    },
  ];

  it('walks allowed steps from Backlog to In Progress', () => {
    const path = findModePath('s1', 'IN_PROGRESS', statusesById(columns), transitions);
    expect(path?.map((step) => step.id)).toEqual(['t1', 't2']);
  });

  it('finds the way into QA through the allowed steps', () => {
    const qa = status('s5', 'qa_testing', 'IN_PROGRESS');
    const all = [...columns, { status: qa, tickets: [], wipLimit: null, overWip: false }];
    const withQa: WorkflowTransitionItem[] = [
      ...transitions,
      {
        id: 't3',
        name: 'Send to QA',
        fromStatusId: 's3',
        toStatusId: 's5',
        allowedRoleKeys: [],
        requiredFields: [],
        requireAcceptanceCriteria: false,
        requireCodeReviewUrl: false,
      },
    ];
    expect(findModePath('s3', 'QA', statusesById(all), withQa)?.map((step) => step.id)).toEqual([
      't3',
    ]);
    expect(findModePath('s5', 'QA', statusesById(all), withQa)).toEqual([]);
  });

  it('returns no path when Done is unreachable', () => {
    expect(findModePath('s1', 'DONE', statusesById(columns), transitions)).toBeNull();
  });
});
