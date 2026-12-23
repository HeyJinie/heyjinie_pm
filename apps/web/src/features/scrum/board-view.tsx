'use client';

import { useQueryClient } from '@tanstack/react-query';
import type { BoardDetail, BoardTicketItem, WorkflowTransitionItem } from '@hey/shared-types';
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
import {
  scrumKeys,
  useBacklogOverview,
  useBoard,
  useMoveBoardTicket,
  type BoardFilters,
} from './api';

function moveTicketOnBoard(
  board: BoardDetail,
  ticket: BoardTicketItem,
  toStatusId: string,
): BoardDetail {
  return {
    ...board,
    columns: board.columns.map((column) => ({
      ...column,
      tickets:
        column.status.id === ticket.status.id
          ? column.tickets.filter((item) => item.id !== ticket.id)
          : column.status.id === toStatusId
            ? [...column.tickets, { ...ticket, status: column.status }]
            : column.tickets,
    })),
  };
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
                description="The board shows one project's tickets in workflow columns."
              />
            )}
          </>
        )}
      </QueryState>
    </div>
  );
}

export function BoardView({ projectKey }: { projectKey: string }) {
  const [q, setQ] = useState('');
  const [assigneeId, setAssigneeId] = useState('');
  const [labelId, setLabelId] = useState('');
  const [type, setType] = useState('');
  const [priority, setPriority] = useState('');
  const [swimlane, setSwimlane] = useState('none');
  const filters: BoardFilters = {
    q: q || undefined,
    assigneeId: assigneeId || undefined,
    labelId: labelId || undefined,
    type: type || undefined,
    priority: priority || undefined,
    swimlane: swimlane === 'none' ? undefined : swimlane,
  };
  const board = useBoard(projectKey, filters);
  const move = useMoveBoardTicket(projectKey);
  const client = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<{
    ticket: BoardTicketItem;
    transition: WorkflowTransitionItem;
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
  const initialStatusId = board.data?.columns.find((column) => column.status.isInitial)?.status.id;

  const ticketsById = useMemo(() => {
    const map = new Map<string, BoardTicketItem>();
    for (const column of board.data?.columns ?? []) {
      for (const ticket of column.tickets) map.set(ticket.id, ticket);
    }
    return map;
  }, [board.data]);

  async function applyMove(
    ticket: BoardTicketItem,
    toStatusId: string,
    extra?: { blockerReason?: string; acceptanceCriteria?: string; codeReviewUrl?: string },
  ) {
    if (ticket.status.id === toStatusId || moving.current) return;
    const transition = ticket.availableTransitions.find((item) => item.toStatusId === toStatusId);
    if (!transition) {
      setError('That status change is not allowed from the current status.');
      return;
    }
    const needsBlocker = transition.requiredFields.includes('blockerReason');
    if (
      (needsBlocker && !extra?.blockerReason) ||
      (transition.requireAcceptanceCriteria && !extra?.acceptanceCriteria) ||
      (transition.requireCodeReviewUrl && !extra?.codeReviewUrl)
    ) {
      setPending({ ticket, transition });
      setBlockerReason(extra?.blockerReason ?? '');
      setAcceptanceCriteria(extra?.acceptanceCriteria ?? '');
      setCodeReviewUrl(extra?.codeReviewUrl ?? '');
      return;
    }

    const queryKey = scrumKeys.board(projectKey, filters);
    const previous = client.getQueryData<BoardDetail>(queryKey);
    moving.current = true;
    setError(null);
    if (previous) client.setQueryData(queryKey, moveTicketOnBoard(previous, ticket, toStatusId));
    try {
      await move.mutateAsync({
        ticketKey: ticket.key,
        toStatusId,
        blockerReason: extra?.blockerReason,
        acceptanceCriteria: extra?.acceptanceCriteria,
        codeReviewUrl: extra?.codeReviewUrl,
      });
      setPending(null);
    } catch (err) {
      if (previous) client.setQueryData(queryKey, previous);
      setError(mutationErrorMessage(err));
    } finally {
      moving.current = false;
    }
  }

  return (
    <div className="space-y-4">
      <QueryState query={board}>
        {(data) => (
          <>
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div className="flex flex-wrap gap-2">
                <Input
                  value={q}
                  onChange={(event) => setQ(event.target.value)}
                  placeholder="Search tickets"
                  aria-label="Search tickets"
                  className="w-52"
                />
                <Select
                  value={assigneeId}
                  onChange={(event) => setAssigneeId(event.target.value)}
                  aria-label="Assignee"
                  className="w-48"
                >
                  <option value="">All people</option>
                  {data.assignees.map((person) => (
                    <option key={person.id} value={person.id}>
                      {person.name}
                    </option>
                  ))}
                </Select>
                <Select
                  value={labelId}
                  onChange={(event) => setLabelId(event.target.value)}
                  aria-label="Label"
                  className="w-40"
                >
                  <option value="">All labels</option>
                  {data.labels.map((label) => (
                    <option key={label.id} value={label.id}>
                      {label.name}
                    </option>
                  ))}
                </Select>
                <Select
                  value={type}
                  onChange={(event) => setType(event.target.value)}
                  aria-label="Issue type"
                  className="w-36"
                >
                  <option value="">All types</option>
                  <option value="EPIC">Epic</option>
                  <option value="STORY">Story</option>
                  <option value="TASK">Task</option>
                  <option value="BUG">Bug</option>
                  <option value="SUBTASK">Subtask</option>
                  <option value="IMPROVEMENT">Improvement</option>
                  <option value="TECHNICAL_DEBT">Technical debt</option>
                  <option value="RESEARCH">Research</option>
                </Select>
                <Select
                  value={priority}
                  onChange={(event) => setPriority(event.target.value)}
                  aria-label="Priority"
                  className="w-36"
                >
                  <option value="">All priorities</option>
                  <option value="CRITICAL">Critical</option>
                  <option value="HIGH">High</option>
                  <option value="MEDIUM">Medium</option>
                  <option value="LOW">Low</option>
                </Select>
                <Select
                  value={swimlane}
                  onChange={(event) => setSwimlane(event.target.value)}
                  aria-label="Swimlane"
                  className="w-40"
                >
                  <option value="none">No swimlanes</option>
                  <option value="assignee">By assignee</option>
                  <option value="epic">By epic</option>
                </Select>
              </div>
              {canCreate ? (
                <Button asChild>
                  <Link href={`/projects/${data.project.key}/tickets/new`}>Create ticket</Link>
                </Button>
              ) : null}
            </div>

            {error ? <Alert>{error}</Alert> : null}

            {pending ? (
              <div className="space-y-3 rounded-lg border bg-card p-4">
                <p className="text-sm font-medium">
                  Move {pending.ticket.key} with {pending.transition.name}
                </p>
                {pending.transition.requiredFields.includes('blockerReason') ? (
                  <Input
                    value={blockerReason}
                    onChange={(event) => setBlockerReason(event.target.value)}
                    placeholder="Blocker reason"
                    aria-label="Blocker reason"
                  />
                ) : null}
                {pending.transition.requireAcceptanceCriteria ? (
                  <Input
                    value={acceptanceCriteria}
                    onChange={(event) => setAcceptanceCriteria(event.target.value)}
                    placeholder="Acceptance criteria"
                    aria-label="Acceptance criteria"
                  />
                ) : null}
                {pending.transition.requireCodeReviewUrl ? (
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
                      void applyMove(pending.ticket, pending.transition.toStatusId, {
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

            {(data.swimlanes.length
              ? data.swimlanes
              : [{ id: 'all', name: 'All tickets', columns: data.columns }]
            ).map((lane) => (
              <div key={lane.id} className="space-y-2">
                {data.swimlane !== 'none' ? (
                  <h3 className="text-sm font-medium">{lane.name}</h3>
                ) : null}
                <div className="flex gap-3 overflow-x-auto pb-2">
                  {lane.columns.map((column) => (
                    <section
                      key={column.status.id}
                      className="flex w-72 shrink-0 flex-col rounded-lg bg-muted/60 p-2"
                      onDragOver={(event) => {
                        if (canMove) event.preventDefault();
                      }}
                      onDrop={(event) => {
                        event.preventDefault();
                        const ticketId = event.dataTransfer.getData('text/plain');
                        const ticket = ticketsById.get(ticketId);
                        if (ticket) void applyMove(ticket, column.status.id);
                      }}
                    >
                      <h2 className="px-1 pb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                        {column.status.name} {column.tickets.length}
                        {column.wipLimit ? ` / ${column.wipLimit}` : ''}
                        {column.overWip ? ' · over WIP' : ''}
                      </h2>
                      <div className="flex min-h-40 flex-col gap-2">
                        {column.tickets.map((ticket) => (
                          <article
                            key={ticket.id}
                            draggable={canMove}
                            onDragStart={(event) => {
                              event.dataTransfer.setData('text/plain', ticket.id);
                              event.dataTransfer.effectAllowed = 'move';
                            }}
                            className="rounded-md border bg-card p-3 shadow-xs"
                          >
                            <Link
                              href={`/projects/${data.project.key}/issues/${ticket.key}`}
                              className="text-sm font-medium hover:underline"
                            >
                              {ticket.title}
                            </Link>
                            <div className="mt-2 flex items-center justify-between gap-2">
                              <span className="font-mono text-xs text-muted-foreground">
                                {ticket.key}
                              </span>
                              {ticket.assignee ? (
                                <UserAvatar
                                  name={ticket.assignee.name}
                                  src={ticket.assignee.avatarUrl}
                                  size="sm"
                                />
                              ) : (
                                <span className="text-xs text-muted-foreground">Unassigned</span>
                              )}
                            </div>
                            {canMove && ticket.availableTransitions.length > 0 ? (
                              <Select
                                className="mt-2 h-8"
                                value=""
                                aria-label={`Move ${ticket.key}`}
                                onChange={(event) => {
                                  const toStatusId = event.target.value;
                                  if (toStatusId) void applyMove(ticket, toStatusId);
                                }}
                              >
                                <option value="">Move to…</option>
                                {ticket.availableTransitions.map((transition) => {
                                  const target = data.columns.find(
                                    (item) => item.status.id === transition.toStatusId,
                                  );
                                  return (
                                    <option key={transition.id} value={transition.toStatusId}>
                                      {target?.status.name ?? transition.name}
                                    </option>
                                  );
                                })}
                              </Select>
                            ) : null}
                          </article>
                        ))}
                        {canCreate && column.status.id === initialStatusId ? (
                          <Button variant="outline" size="sm" asChild>
                            <Link href={`/projects/${data.project.key}/tickets/new`}>+</Link>
                          </Button>
                        ) : null}
                      </div>
                    </section>
                  ))}
                </div>
              </div>
            ))}
          </>
        )}
      </QueryState>
    </div>
  );
}
