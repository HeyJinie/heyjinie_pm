'use client';

import { useQueryClient } from '@tanstack/react-query';
import type {
  BoardDetail,
  BoardTicketItem,
  TicketPriority,
  WorkflowTransitionItem,
} from '@hey/shared-types';
import { Plus } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { getSocket } from '@/features/realtime/socket';
import { mutationErrorMessage, QueryState } from '@/components/states/query-state';
import { EmptyState } from '@/components/states/states';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { UserAvatar } from '@/features/people/user-avatar';
import { cn } from '@/lib/utils';
import { scrumKeys, useBacklogOverview, useBoard, useMoveBoardTicket } from './api';
import {
  findModePath,
  groupTicketsByMode,
  laneOf,
  statusesById,
  type BoardLane,
} from './board-modes';

function moveTicketOnBoard(
  board: BoardDetail,
  ticket: BoardTicketItem,
  toStatusId: string,
): BoardDetail {
  const nextStatus =
    board.columns.find((column) => column.status.id === toStatusId)?.status ?? ticket.status;
  return {
    ...board,
    columns: board.columns.map((column) => ({
      ...column,
      tickets:
        column.status.id === ticket.status.id
          ? column.tickets.filter((item) => item.id !== ticket.id)
          : column.status.id === toStatusId
            ? [...column.tickets, { ...ticket, status: nextStatus }]
            : column.tickets,
    })),
  };
}

function PriorityMark({ priority }: { priority: TicketPriority }) {
  const tone =
    priority === 'CRITICAL' || priority === 'HIGH'
      ? 'bg-destructive text-destructive-foreground'
      : priority === 'MEDIUM'
        ? 'bg-warning text-foreground'
        : 'bg-primary text-primary-foreground';
  return (
    <span
      title={priority.toLowerCase()}
      className={cn(
        'inline-flex size-4 items-center justify-center rounded-full text-[10px] font-bold leading-none',
        tone,
      )}
    >
      !
    </span>
  );
}

export function BoardHome() {
  const overview = useBacklogOverview();
  const [project, setProject] = useState('HEY');
  return (
    <div className="space-y-4">
      <QueryState query={overview}>
        {(projects) => (
          <>
            <Select
              value={project}
              onChange={(event) => setProject(event.target.value)}
              aria-label="Project"
              className="max-w-xs"
            >
              <option value="">Choose a project</option>
              {projects.map((item) => (
                <option key={item.id} value={item.key}>
                  {item.key} · {item.name}
                </option>
              ))}
            </Select>
            {project ? (
              <BoardView projectKey={project} />
            ) : (
              <EmptyState
                title="Choose a project"
                description="The board shows one project's tickets in To Do, In Progress and Done."
              />
            )}
          </>
        )}
      </QueryState>
    </div>
  );
}

export function BoardView({ projectKey }: { projectKey: string }) {
  const board = useBoard(projectKey, {});
  const move = useMoveBoardTicket(projectKey);
  const client = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<{
    ticket: BoardTicketItem;
    path: WorkflowTransitionItem[];
    step: number;
  } | null>(null);
  const [blockerReason, setBlockerReason] = useState('');
  const [acceptanceCriteria, setAcceptanceCriteria] = useState('');
  const [codeReviewUrl, setCodeReviewUrl] = useState('');
  const moving = useRef(false);

  useEffect(() => {
    const projectId = board.data?.project.id;
    if (!projectId) return;
    const socket = getSocket();
    socket.emit('joinProject', { projectId });
    const refresh = () => {
      void client.invalidateQueries({ queryKey: ['board', projectKey] });
    };
    socket.on('board.updated', refresh);
    socket.on('ticket.updated', refresh);
    return () => {
      socket.off('board.updated', refresh);
      socket.off('ticket.updated', refresh);
    };
  }, [board.data?.project.id, client, projectKey]);

  const canMove = board.data?.permissions.includes('tickets.transition') ?? false;
  const canCreate = board.data?.permissions.includes('tickets.create') ?? false;

  const ticketsById = useMemo(() => {
    const map = new Map<string, BoardTicketItem>();
    for (const column of board.data?.columns ?? []) {
      for (const ticket of column.tickets) map.set(ticket.id, ticket);
    }
    return map;
  }, [board.data]);

  async function runPath(
    ticket: BoardTicketItem,
    path: WorkflowTransitionItem[],
    startAt: number,
    extra?: { blockerReason?: string; acceptanceCriteria?: string; codeReviewUrl?: string },
  ) {
    if (path.length === 0 || moving.current) return;
    const queryKey = scrumKeys.board(projectKey, {});
    const previous = client.getQueryData<BoardDetail>(queryKey);
    moving.current = true;
    setError(null);
    let current = ticket;
    try {
      for (let index = startAt; index < path.length; index += 1) {
        const transition = path[index]!;
        const needsBlocker = transition.requiredFields.includes('blockerReason');
        const extras = index === startAt ? extra : undefined;
        if (
          (needsBlocker && !extras?.blockerReason) ||
          (transition.requireAcceptanceCriteria && !extras?.acceptanceCriteria) ||
          (transition.requireCodeReviewUrl && !extras?.codeReviewUrl)
        ) {
          setPending({ ticket: current, path, step: index });
          setBlockerReason(extras?.blockerReason ?? '');
          setAcceptanceCriteria(extras?.acceptanceCriteria ?? '');
          setCodeReviewUrl(extras?.codeReviewUrl ?? '');
          return;
        }
        const snapshot = client.getQueryData<BoardDetail>(queryKey);
        if (snapshot) {
          client.setQueryData(
            queryKey,
            moveTicketOnBoard(snapshot, current, transition.toStatusId),
          );
        }
        await move.mutateAsync({
          ticketKey: current.key,
          toStatusId: transition.toStatusId,
          blockerReason: extras?.blockerReason,
          acceptanceCriteria: extras?.acceptanceCriteria,
          codeReviewUrl: extras?.codeReviewUrl,
        });
        current = { ...current, status: { ...current.status, id: transition.toStatusId } };
      }
      setPending(null);
    } catch (err) {
      if (previous) client.setQueryData(queryKey, previous);
      setError(mutationErrorMessage(err));
    } finally {
      moving.current = false;
    }
  }

  function moveToMode(ticket: BoardTicketItem, category: BoardLane, data: BoardDetail) {
    if (laneOf(ticket.status) === category) return;
    const path = findModePath(
      ticket.status.id,
      category,
      statusesById(data.columns),
      data.transitions ?? [],
    );
    if (!path || path.length === 0) {
      setError('That move is not allowed from the current status.');
      return;
    }
    void runPath(ticket, path, 0);
  }

  return (
    <div className="space-y-4">
      <QueryState query={board}>
        {(data) => {
          const modes = groupTicketsByMode(data.columns);
          return (
            <>
              {error ? <Alert>{error}</Alert> : null}

              {pending ? (
                <div className="space-y-3 rounded-lg border bg-card p-4">
                  <p className="text-sm font-medium">
                    Move {pending.ticket.key}: {pending.path[pending.step]?.name}
                  </p>
                  {pending.path[pending.step]?.requiredFields.includes('blockerReason') ? (
                    <Input
                      value={blockerReason}
                      onChange={(event) => setBlockerReason(event.target.value)}
                      placeholder="Blocker reason"
                      aria-label="Blocker reason"
                    />
                  ) : null}
                  {pending.path[pending.step]?.requireAcceptanceCriteria ? (
                    <Input
                      value={acceptanceCriteria}
                      onChange={(event) => setAcceptanceCriteria(event.target.value)}
                      placeholder="Acceptance criteria"
                      aria-label="Acceptance criteria"
                    />
                  ) : null}
                  {pending.path[pending.step]?.requireCodeReviewUrl ? (
                    <Input
                      value={codeReviewUrl}
                      onChange={(event) => setCodeReviewUrl(event.target.value)}
                      placeholder="Code review URL"
                      aria-label="Code review URL"
                    />
                  ) : null}
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      onClick={() =>
                        void runPath(pending.ticket, pending.path, pending.step, {
                          blockerReason,
                          acceptanceCriteria,
                          codeReviewUrl,
                        })
                      }
                    >
                      Move ticket
                    </Button>
                    <Button type="button" variant="outline" onClick={() => setPending(null)}>
                      Cancel
                    </Button>
                  </div>
                </div>
              ) : null}

              <div className="grid min-h-[calc(100vh-14rem)] gap-4 md:grid-cols-2 xl:grid-cols-4">
                {modes.map((column) => (
                  <section
                    key={column.category}
                    className="flex min-h-[32rem] flex-col rounded-xl bg-muted/70 p-3"
                    onDragOver={(event) => {
                      if (canMove) event.preventDefault();
                    }}
                    onDrop={(event) => {
                      event.preventDefault();
                      const ticketId = event.dataTransfer.getData('text/plain');
                      const ticket = ticketsById.get(ticketId);
                      if (ticket) moveToMode(ticket, column.category, data);
                    }}
                  >
                    <div className="mb-3 flex items-center justify-between gap-2 px-1">
                      <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                        {column.name}{' '}
                        <span className="font-medium text-muted-foreground/80">
                          {column.tickets.length}
                        </span>
                      </h2>
                      {canCreate ? (
                        <Link
                          href={`/projects/${data.project.key}/tickets/new`}
                          className="rounded p-1 text-muted-foreground hover:bg-card hover:text-foreground"
                          aria-label={`Create issue in ${column.name}`}
                        >
                          <Plus className="size-4" />
                        </Link>
                      ) : null}
                    </div>
                    <div className="flex flex-1 flex-col gap-2">
                      {column.tickets.map((ticket) => (
                        <article
                          key={ticket.id}
                          draggable={canMove}
                          onDragStart={(event) => {
                            event.dataTransfer.setData('text/plain', ticket.id);
                            event.dataTransfer.effectAllowed = 'move';
                          }}
                          className="group rounded-lg border bg-card p-3 shadow-sm"
                        >
                          <Link
                            href={`/projects/${data.project.key}/issues/${ticket.key}`}
                            className="block text-sm font-medium leading-snug hover:underline"
                          >
                            {ticket.title}
                          </Link>
                          <div className="mt-3 flex items-center justify-between gap-2">
                            <span className="font-mono text-xs text-muted-foreground">
                              {ticket.key}
                            </span>
                            <div className="flex items-center gap-1.5">
                              <PriorityMark priority={ticket.priority} />
                              {ticket.assignee ? (
                                <UserAvatar
                                  name={ticket.assignee.name}
                                  src={ticket.assignee.avatarUrl}
                                  size="sm"
                                />
                              ) : (
                                <span className="size-6 rounded-full bg-muted" aria-hidden />
                              )}
                            </div>
                          </div>
                          {canMove ? (
                            <label className="mt-2 hidden group-focus-within:block group-hover:block">
                              <span className="sr-only">Move {ticket.key}</span>
                              <Select
                                className="h-8"
                                value=""
                                aria-label={`Move ${ticket.key}`}
                                onChange={(event) => {
                                  const category = event.target.value as BoardLane;
                                  if (category) moveToMode(ticket, category, data);
                                }}
                              >
                                <option value="">Move to…</option>
                                {modes
                                  .filter((mode) => mode.category !== laneOf(ticket.status))
                                  .map((mode) => (
                                    <option key={mode.category} value={mode.category}>
                                      {mode.name}
                                    </option>
                                  ))}
                              </Select>
                            </label>
                          ) : null}
                        </article>
                      ))}
                      {canCreate ? (
                        <Link
                          href={`/projects/${data.project.key}/tickets/new`}
                          className="mt-auto flex flex-col items-center justify-center gap-2 rounded-lg py-6 text-primary hover:bg-card/70"
                        >
                          <span className="flex size-8 items-center justify-center rounded-md bg-card text-muted-foreground shadow-sm">
                            <Plus className="size-4" />
                          </span>
                          <span className="text-sm font-medium">Create issue</span>
                        </Link>
                      ) : null}
                    </div>
                  </section>
                ))}
              </div>
            </>
          );
        }}
      </QueryState>
    </div>
  );
}
