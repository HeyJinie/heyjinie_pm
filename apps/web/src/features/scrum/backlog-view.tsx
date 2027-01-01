'use client';

import { useQueryClient } from '@tanstack/react-query';
import type {
  BacklogTicketItem,
  SprintDetail,
  StatusCategory,
  TicketPriority,
  TicketType,
  WorkflowTransitionItem,
} from '@hey/shared-types';
import {
  Bookmark,
  Bug,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  ChevronsUp,
  Equal,
  Plus,
  Search,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { apiRequest } from '@/lib/api-client';
import { mutationErrorMessage, QueryState } from '@/components/states/query-state';
import { EmptyState, LoadingRows } from '@/components/states/states';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { UserAvatar } from '@/features/people/user-avatar';
import { useProject } from '@/features/projects/api';
import { useCreateTicket, useLabels, useWorkflow } from '@/features/tickets/api';
import { TICKET_TYPE_LABEL } from '@/features/tickets/format';
import { calendarDate } from '@/lib/datetime';
import { cn } from '@/lib/utils';
import {
  scrumKeys,
  useBacklog,
  useBacklogOverview,
  useCreateSprint,
  useOpenSprintDetails,
  useReorderBacklog,
} from './api';
import { BacklogIssuePanel } from './backlog-issue-panel';
import {
  formatSprintRange,
  matchesBacklogFilters,
  MODE_LABEL,
  sortOpenSprints,
  statusCounts,
  TYPE_MARK,
  uniqueEpics,
  type BacklogFilters,
} from './backlog-model';
import { findModePath } from './board-modes';

const EMPTY_FILTERS: BacklogFilters = {
  q: '',
  type: '',
  epicId: '',
  labelId: '',
  assigneeId: '',
};

export function BacklogHome() {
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
              <BacklogView projectKey={project} />
            ) : (
              <EmptyState
                title="Choose a project"
                description="The backlog is planned per project. Pick one to see sprints and issues."
              />
            )}
          </>
        )}
      </QueryState>
    </div>
  );
}

export function BacklogView({ projectKey }: { projectKey: string }) {
  const project = useProject(projectKey);
  const backlog = useBacklog(projectKey, { includeDone: true });
  const sprints = useOpenSprintDetails(projectKey);
  const labels = useLabels(projectKey);
  const workflow = useWorkflow(projectKey);
  const createTicket = useCreateTicket(projectKey);
  const createSprint = useCreateSprint(projectKey);
  const reorder = useReorderBacklog(projectKey);
  const client = useQueryClient();
  const [filters, setFilters] = useState<BacklogFilters>(EMPTY_FILTERS);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [creatingIn, setCreatingIn] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<{
    ticket: BacklogTicketItem;
    path: WorkflowTransitionItem[];
    step: number;
  } | null>(null);
  const [blockerReason, setBlockerReason] = useState('');
  const [acceptanceCriteria, setAcceptanceCriteria] = useState('');
  const [codeReviewUrl, setCodeReviewUrl] = useState('');
  const [drag, setDrag] = useState<{ ticketId: string; sprintId: string | null } | null>(null);

  const canManage = project.data?.permissions.includes('sprints.manage') ?? false;
  const canCreate = project.data?.permissions.includes('tickets.create') ?? false;
  const canMove = project.data?.permissions.includes('tickets.transition') ?? false;

  const openSprints = useMemo(() => sortOpenSprints(sprints.data ?? []), [sprints.data]);
  const allTickets = useMemo(() => {
    const items = [...(backlog.data ?? [])];
    for (const sprint of openSprints) items.push(...sprint.tickets);
    return items;
  }, [backlog.data, openSprints]);
  const epics = useMemo(() => uniqueEpics(allTickets), [allTickets]);
  const visibleBacklog = (backlog.data ?? []).filter((ticket) =>
    matchesBacklogFilters(ticket, filters),
  );

  async function refresh() {
    await Promise.all([
      client.invalidateQueries({ queryKey: ['backlog', projectKey] }),
      client.invalidateQueries({ queryKey: scrumKeys.openSprints(projectKey) }),
      client.invalidateQueries({ queryKey: scrumKeys.sprints(projectKey) }),
      client.invalidateQueries({ queryKey: ['board', projectKey] }),
      client.invalidateQueries({ queryKey: ['tickets', 'detail'] }),
    ]);
  }

  async function run(action: () => Promise<unknown>) {
    setError(null);
    try {
      await action();
      await refresh();
    } catch (err) {
      setError(mutationErrorMessage(err));
    }
  }

  async function runPath(
    ticket: BacklogTicketItem,
    path: WorkflowTransitionItem[],
    startAt: number,
    extra?: { blockerReason?: string; acceptanceCriteria?: string; codeReviewUrl?: string },
  ) {
    setError(null);
    try {
      for (let index = startAt; index < path.length; index += 1) {
        const transition = path[index]!;
        const extras = index === startAt ? extra : undefined;
        if (
          (transition.requiredFields.includes('blockerReason') && !extras?.blockerReason) ||
          (transition.requireAcceptanceCriteria && !extras?.acceptanceCriteria) ||
          (transition.requireCodeReviewUrl && !extras?.codeReviewUrl)
        ) {
          setPending({ ticket, path, step: index });
          setBlockerReason(extras?.blockerReason ?? '');
          setAcceptanceCriteria(extras?.acceptanceCriteria ?? '');
          setCodeReviewUrl(extras?.codeReviewUrl ?? '');
          return;
        }
        await apiRequest(`/tickets/${ticket.key}/transition`, {
          method: 'POST',
          body: {
            toStatusId: transition.toStatusId,
            blockerReason: extras?.blockerReason,
            acceptanceCriteria: extras?.acceptanceCriteria,
            codeReviewUrl: extras?.codeReviewUrl,
          },
        });
      }
      setPending(null);
      await refresh();
    } catch (err) {
      setError(mutationErrorMessage(err));
    }
  }

  function moveToMode(ticket: BacklogTicketItem, category: StatusCategory) {
    if (!workflow.data || ticket.status.category === category) return;
    const statuses = new Map(workflow.data.statuses.map((status) => [status.id, status]));
    const path = findModePath(ticket.status.id, category, statuses, workflow.data.transitions);
    if (!path || path.length === 0) {
      setError('That move is not allowed from the current status.');
      return;
    }
    void runPath(ticket, path, 0);
  }

  async function changeSprint(ticketId: string, nextSprintId: string | null) {
    const current = openSprints.find((sprint) =>
      sprint.tickets.some((ticket) => ticket.id === ticketId),
    );
    if ((current?.id ?? null) === nextSprintId) return;
    if (current) {
      await apiRequest(`/sprints/${current.id}/tickets/${ticketId}`, { method: 'DELETE' });
    }
    if (nextSprintId) {
      await apiRequest(`/sprints/${nextSprintId}/tickets`, {
        method: 'POST',
        body: { ticketIds: [ticketId] },
      });
    }
  }

  async function dropOnSection(sprintId: string | null) {
    if (!drag || !canManage) return;
    const ticketId = drag.ticketId;
    setDrag(null);
    if (drag.sprintId === sprintId) return;
    await run(() => changeSprint(ticketId, sprintId));
  }

  async function dropOnTicket(
    target: BacklogTicketItem,
    sectionTickets: BacklogTicketItem[],
    sprintId: string | null,
  ) {
    if (!drag || !canManage) return;
    const ticketId = drag.ticketId;
    const fromSprint = drag.sprintId;
    setDrag(null);
    if (fromSprint !== sprintId) {
      await run(async () => {
        await changeSprint(ticketId, sprintId);
        const ids = sectionTickets.map((ticket) => ticket.id).filter((id) => id !== ticketId);
        const index = ids.indexOf(target.id);
        ids.splice(index < 0 ? ids.length : index, 0, ticketId);
        if (sprintId) {
          await apiRequest(`/sprints/${sprintId}/reorder`, {
            method: 'POST',
            body: { ticketIds: ids },
          });
        } else {
          await reorder.mutateAsync(ids);
        }
      });
      return;
    }
    const ids = sectionTickets.map((ticket) => ticket.id);
    const from = ids.indexOf(ticketId);
    const to = ids.indexOf(target.id);
    if (from < 0 || to < 0 || from === to) return;
    const next = [...ids];
    next.splice(from, 1);
    next.splice(to, 0, ticketId);
    await run(async () => {
      if (sprintId) {
        await apiRequest(`/sprints/${sprintId}/reorder`, {
          method: 'POST',
          body: { ticketIds: next },
        });
      } else {
        await reorder.mutateAsync(next);
      }
    });
  }

  async function createIssue(sprintId: string | null) {
    const title = draftTitle.trim();
    if (!title) return;
    // Empty the box right away: on a slow connection every extra Enter or click
    // would otherwise send the same title again and create another copy.
    setDraftTitle('');
    await run(async () => {
      try {
        const ticket = await createTicket.mutateAsync({ title, type: 'TASK', priority: 'MEDIUM' });
        if (sprintId) {
          await apiRequest(`/sprints/${sprintId}/tickets`, {
            method: 'POST',
            body: { ticketIds: [ticket.id] },
          });
        }
        setCreatingIn(null);
        setSelectedKey(ticket.key);
      } catch (err) {
        setDraftTitle(title); // nothing was created: give the text back
        throw err;
      }
    });
  }

  if (project.isPending || backlog.isPending || sprints.isPending) {
    return <LoadingRows rows={8} />;
  }

  return (
    <QueryState query={project}>
      {(projectData) => (
        <div className="flex min-h-[calc(100vh-12rem)] flex-col gap-4 lg:flex-row">
          <div className="min-w-0 flex-1 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-sm text-muted-foreground">Projects / {projectData.name}</p>
                <h2 className="text-2xl font-semibold tracking-tight">Backlog</h2>
              </div>
              {canManage ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={createSprint.isPending}
                  onClick={() =>
                    void run(() =>
                      createSprint.mutateAsync({
                        name: `Sprint ${openSprints.length + 1}`,
                        startDate: calendarDate(0),
                        endDate: calendarDate(13),
                      }),
                    )
                  }
                >
                  Create sprint
                </Button>
              ) : null}
            </div>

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

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={filters.q}
                  onChange={(event) =>
                    setFilters((current) => ({ ...current, q: event.target.value }))
                  }
                  placeholder="Search backlog"
                  aria-label="Search backlog"
                  className="h-8 w-52 pl-8"
                />
              </div>
              <div className="flex items-center gap-1">
                {projectData.members.slice(0, 6).map((member) => (
                  <button
                    key={member.id}
                    type="button"
                    title={member.name}
                    aria-label={`Filter by ${member.name}`}
                    aria-pressed={filters.assigneeId === member.id}
                    onClick={() =>
                      setFilters((current) => ({
                        ...current,
                        assigneeId: current.assigneeId === member.id ? '' : member.id,
                      }))
                    }
                    className={cn(
                      'rounded-full ring-2 ring-background',
                      filters.assigneeId === member.id && 'ring-primary',
                    )}
                  >
                    <UserAvatar name={member.name} src={member.avatarUrl} size="sm" />
                  </button>
                ))}
              </div>
              <select
                className="h-8 rounded-md border bg-card px-2 text-sm"
                value={filters.epicId}
                aria-label="Epic"
                onChange={(event) =>
                  setFilters((current) => ({ ...current, epicId: event.target.value }))
                }
              >
                <option value="">Epic</option>
                <option value="none">No epic</option>
                {epics.map((epic) => (
                  <option key={epic.id} value={epic.id}>
                    {epic.key} {epic.title}
                  </option>
                ))}
              </select>
              <select
                className="h-8 rounded-md border bg-card px-2 text-sm"
                value={filters.labelId}
                aria-label="Label"
                onChange={(event) =>
                  setFilters((current) => ({ ...current, labelId: event.target.value }))
                }
              >
                <option value="">Label</option>
                {(labels.data ?? []).map((label) => (
                  <option key={label.id} value={label.id}>
                    {label.name}
                  </option>
                ))}
              </select>
              <select
                className="h-8 rounded-md border bg-card px-2 text-sm"
                value={filters.type}
                aria-label="Type"
                onChange={(event) =>
                  setFilters((current) => ({ ...current, type: event.target.value }))
                }
              >
                <option value="">Type</option>
                {Object.entries(TICKET_TYPE_LABEL).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </div>

            {openSprints.map((sprint) => {
              const tickets = sprint.tickets.filter((ticket) =>
                matchesBacklogFilters(ticket, filters),
              );
              return (
                <SprintSection
                  key={sprint.id}
                  sprint={sprint}
                  tickets={tickets}
                  collapsed={Boolean(collapsed[sprint.id])}
                  selectedKey={selectedKey}
                  creating={creatingIn === sprint.id}
                  draftTitle={draftTitle}
                  canManage={canManage}
                  canCreate={canCreate}
                  canMove={canMove}
                  onToggle={() =>
                    setCollapsed((current) => ({ ...current, [sprint.id]: !current[sprint.id] }))
                  }
                  onSelect={setSelectedKey}
                  onMoveMode={moveToMode}
                  onStartCreate={() => {
                    setCreatingIn(sprint.id);
                    setDraftTitle('');
                  }}
                  onDraftTitle={setDraftTitle}
                  onCreate={() => void createIssue(sprint.id)}
                  onCancelCreate={() => setCreatingIn(null)}
                  onDragStart={(ticketId) => setDrag({ ticketId, sprintId: sprint.id })}
                  onDropSection={() => void dropOnSection(sprint.id)}
                  onDropTicket={(ticket) => void dropOnTicket(ticket, sprint.tickets, sprint.id)}
                  onStart={() =>
                    void run(() => apiRequest(`/sprints/${sprint.id}/start`, { method: 'POST' }))
                  }
                  onComplete={() =>
                    void run(() =>
                      apiRequest(`/sprints/${sprint.id}/complete`, {
                        method: 'POST',
                        body: { incompleteAction: 'backlog' },
                      }),
                    )
                  }
                />
              );
            })}

            <BacklogSection
              tickets={visibleBacklog}
              collapsed={Boolean(collapsed.backlog)}
              selectedKey={selectedKey}
              creating={creatingIn === 'backlog'}
              draftTitle={draftTitle}
              canManage={canManage}
              canCreate={canCreate}
              canMove={canMove}
              onToggle={() =>
                setCollapsed((current) => ({ ...current, backlog: !current.backlog }))
              }
              onSelect={setSelectedKey}
              onMoveMode={moveToMode}
              onStartCreate={() => {
                setCreatingIn('backlog');
                setDraftTitle('');
              }}
              onDraftTitle={setDraftTitle}
              onCreate={() => void createIssue(null)}
              onCancelCreate={() => setCreatingIn(null)}
              onDragStart={(ticketId) => setDrag({ ticketId, sprintId: null })}
              onDropSection={() => void dropOnSection(null)}
              onDropTicket={(ticket) => void dropOnTicket(ticket, backlog.data ?? [], null)}
            />
          </div>

          {selectedKey ? (
            <BacklogIssuePanel
              ticketKey={selectedKey}
              projectKey={projectKey}
              sprints={openSprints}
              currentSprintId={
                openSprints.find((sprint) =>
                  sprint.tickets.some((ticket) => ticket.key === selectedKey),
                )?.id ?? null
              }
              members={projectData.members}
              canManageSprints={canManage}
              onClose={() => setSelectedKey(null)}
              onSprintChange={async (ticketId, sprintId) => {
                await changeSprint(ticketId, sprintId);
              }}
            />
          ) : null}
        </div>
      )}
    </QueryState>
  );
}

function SprintSection({
  sprint,
  tickets,
  collapsed,
  selectedKey,
  creating,
  draftTitle,
  canManage,
  canCreate,
  canMove,
  onToggle,
  onSelect,
  onMoveMode,
  onStartCreate,
  onDraftTitle,
  onCreate,
  onCancelCreate,
  onDragStart,
  onDropSection,
  onDropTicket,
  onStart,
  onComplete,
}: {
  sprint: SprintDetail;
  tickets: BacklogTicketItem[];
  collapsed: boolean;
  selectedKey: string | null;
  creating: boolean;
  draftTitle: string;
  canManage: boolean;
  canCreate: boolean;
  canMove: boolean;
  onToggle: () => void;
  onSelect: (key: string) => void;
  onMoveMode: (ticket: BacklogTicketItem, category: StatusCategory) => void;
  onStartCreate: () => void;
  onDraftTitle: (value: string) => void;
  onCreate: () => void;
  onCancelCreate: () => void;
  onDragStart: (ticketId: string) => void;
  onDropSection: () => void;
  onDropTicket: (ticket: BacklogTicketItem) => void;
  onStart: () => void;
  onComplete: () => void;
}) {
  const counts = statusCounts(sprint.tickets);
  const range = formatSprintRange(sprint.startDate, sprint.endDate);
  return (
    <section
      className="rounded-lg border bg-card"
      onDragOver={(event) => {
        if (canManage) event.preventDefault();
      }}
      onDrop={(event) => {
        event.preventDefault();
        onDropSection();
      }}
    >
      <header className="flex flex-wrap items-center gap-2 px-3 py-2">
        <button type="button" onClick={onToggle} aria-expanded={!collapsed} className="p-1">
          {collapsed ? <ChevronRight className="size-4" /> : <ChevronDown className="size-4" />}
        </button>
        <h3 className="text-sm font-semibold">
          {sprint.name}
          {range ? <span className="ml-2 font-normal text-muted-foreground">{range}</span> : null}
          <span className="ml-2 font-normal text-muted-foreground">
            ({sprint.tickets.length} {sprint.tickets.length === 1 ? 'issue' : 'issues'})
          </span>
        </h3>
        <StatusPills counts={counts} />
        <div className="ml-auto flex items-center gap-2">
          {canManage && sprint.status === 'PLANNED' ? (
            <Button type="button" size="sm" variant="outline" onClick={onStart}>
              Start sprint
            </Button>
          ) : null}
          {canManage && sprint.status === 'ACTIVE' ? (
            <Button type="button" size="sm" variant="outline" onClick={onComplete}>
              Complete sprint
            </Button>
          ) : null}
        </div>
      </header>
      {collapsed ? null : (
        <IssueList
          tickets={tickets}
          selectedKey={selectedKey}
          creating={creating}
          draftTitle={draftTitle}
          canManage={canManage}
          canCreate={canCreate}
          canMove={canMove}
          onSelect={onSelect}
          onMoveMode={onMoveMode}
          onStartCreate={onStartCreate}
          onDraftTitle={onDraftTitle}
          onCreate={onCreate}
          onCancelCreate={onCancelCreate}
          onDragStart={onDragStart}
          onDropTicket={onDropTicket}
        />
      )}
    </section>
  );
}

function BacklogSection({
  tickets,
  collapsed,
  selectedKey,
  creating,
  draftTitle,
  canManage,
  canCreate,
  canMove,
  onToggle,
  onSelect,
  onMoveMode,
  onStartCreate,
  onDraftTitle,
  onCreate,
  onCancelCreate,
  onDragStart,
  onDropSection,
  onDropTicket,
}: {
  tickets: BacklogTicketItem[];
  collapsed: boolean;
  selectedKey: string | null;
  creating: boolean;
  draftTitle: string;
  canManage: boolean;
  canCreate: boolean;
  canMove: boolean;
  onToggle: () => void;
  onSelect: (key: string) => void;
  onMoveMode: (ticket: BacklogTicketItem, category: StatusCategory) => void;
  onStartCreate: () => void;
  onDraftTitle: (value: string) => void;
  onCreate: () => void;
  onCancelCreate: () => void;
  onDragStart: (ticketId: string) => void;
  onDropSection: () => void;
  onDropTicket: (ticket: BacklogTicketItem) => void;
}) {
  return (
    <section
      className="rounded-lg border bg-card"
      onDragOver={(event) => {
        if (canManage) event.preventDefault();
      }}
      onDrop={(event) => {
        event.preventDefault();
        onDropSection();
      }}
    >
      <header className="flex items-center gap-2 px-3 py-2">
        <button type="button" onClick={onToggle} aria-expanded={!collapsed} className="p-1">
          {collapsed ? <ChevronRight className="size-4" /> : <ChevronDown className="size-4" />}
        </button>
        <h3 className="text-sm font-semibold">
          Backlog
          <span className="ml-2 font-normal text-muted-foreground">
            ({tickets.length} {tickets.length === 1 ? 'issue' : 'issues'})
          </span>
        </h3>
        <StatusPills counts={statusCounts(tickets)} />
      </header>
      {collapsed ? null : (
        <IssueList
          tickets={tickets}
          selectedKey={selectedKey}
          creating={creating}
          draftTitle={draftTitle}
          canManage={canManage}
          canCreate={canCreate}
          canMove={canMove}
          onSelect={onSelect}
          onMoveMode={onMoveMode}
          onStartCreate={onStartCreate}
          onDraftTitle={onDraftTitle}
          onCreate={onCreate}
          onCancelCreate={onCancelCreate}
          onDragStart={onDragStart}
          onDropTicket={onDropTicket}
        />
      )}
    </section>
  );
}

function IssueList({
  tickets,
  selectedKey,
  creating,
  draftTitle,
  canManage,
  canCreate,
  canMove,
  onSelect,
  onMoveMode,
  onStartCreate,
  onDraftTitle,
  onCreate,
  onCancelCreate,
  onDragStart,
  onDropTicket,
}: {
  tickets: BacklogTicketItem[];
  selectedKey: string | null;
  creating: boolean;
  draftTitle: string;
  canManage: boolean;
  canCreate: boolean;
  canMove: boolean;
  onSelect: (key: string) => void;
  onMoveMode: (ticket: BacklogTicketItem, category: StatusCategory) => void;
  onStartCreate: () => void;
  onDraftTitle: (value: string) => void;
  onCreate: () => void;
  onCancelCreate: () => void;
  onDragStart: (ticketId: string) => void;
  onDropTicket: (ticket: BacklogTicketItem) => void;
}) {
  return (
    <div className="border-t">
      {tickets.map((ticket) => (
        <IssueRow
          key={ticket.id}
          ticket={ticket}
          selected={selectedKey === ticket.key}
          canManage={canManage}
          canMove={canMove}
          onSelect={() => onSelect(ticket.key)}
          onMoveMode={(category) => onMoveMode(ticket, category)}
          onDragStart={() => onDragStart(ticket.id)}
          onDrop={() => onDropTicket(ticket)}
        />
      ))}
      {canCreate ? (
        creating ? (
          <form
            className="flex items-center gap-2 px-3 py-2"
            onSubmit={(event) => {
              event.preventDefault();
              onCreate();
            }}
          >
            <Input
              value={draftTitle}
              onChange={(event) => onDraftTitle(event.target.value)}
              placeholder="What needs to be done?"
              aria-label="New issue title"
              autoFocus
              className="h-8"
            />
            <Button type="submit" size="sm">
              Create
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={onCancelCreate}>
              Cancel
            </Button>
          </form>
        ) : (
          <button
            type="button"
            onClick={onStartCreate}
            className="flex w-full items-center gap-2 px-3 py-2 text-sm text-muted-foreground hover:bg-muted/60"
          >
            <Plus className="size-4" />
            Create issue
          </button>
        )
      ) : null}
    </div>
  );
}

function IssueRow({
  ticket,
  selected,
  canManage,
  canMove,
  onSelect,
  onMoveMode,
  onDragStart,
  onDrop,
}: {
  ticket: BacklogTicketItem;
  selected: boolean;
  canManage: boolean;
  canMove: boolean;
  onSelect: () => void;
  onMoveMode: (category: StatusCategory) => void;
  onDragStart: () => void;
  onDrop: () => void;
}) {
  return (
    <div
      draggable={canManage}
      onDragStart={(event) => {
        event.dataTransfer.setData('text/plain', ticket.id);
        event.dataTransfer.effectAllowed = 'move';
        onDragStart();
      }}
      onDragOver={(event) => event.preventDefault()}
      onDrop={(event) => {
        event.preventDefault();
        event.stopPropagation();
        onDrop();
      }}
      className={cn(
        'flex items-center gap-2 border-b px-3 py-1.5 text-sm last:border-b-0 hover:bg-muted/50',
        selected && 'bg-primary/10',
      )}
    >
      <input
        type="checkbox"
        checked={selected}
        onChange={onSelect}
        aria-label={`Select ${ticket.key}`}
      />
      <TypeMark type={ticket.type} />
      <button type="button" onClick={onSelect} className="font-mono text-xs text-muted-foreground">
        {ticket.key}
      </button>
      <button type="button" onClick={onSelect} className="min-w-0 flex-1 truncate text-left">
        {ticket.title}
      </button>
      <select
        className={cn(
          'h-6 rounded px-1.5 text-[10px] font-semibold uppercase',
          ticket.status.category === 'IN_PROGRESS' && 'bg-primary/10 text-primary',
          ticket.status.category === 'DONE' && 'bg-success/15 text-success',
          ticket.status.category === 'TODO' && 'bg-muted text-muted-foreground',
        )}
        value={ticket.status.category}
        disabled={!canMove}
        aria-label={`Status of ${ticket.key}`}
        onClick={(event) => event.stopPropagation()}
        onChange={(event) => onMoveMode(event.target.value as StatusCategory)}
      >
        <option value="TODO">{MODE_LABEL.TODO}</option>
        <option value="IN_PROGRESS">{MODE_LABEL.IN_PROGRESS}</option>
        <option value="DONE">{MODE_LABEL.DONE}</option>
      </select>
      <span className="w-6 text-center text-xs text-muted-foreground">
        {ticket.storyPoints ?? '–'}
      </span>
      <PriorityIcon priority={ticket.priority} />
      {ticket.assignee ? (
        <UserAvatar name={ticket.assignee.name} src={ticket.assignee.avatarUrl} size="sm" />
      ) : (
        <span className="size-6 rounded-full bg-muted" aria-hidden />
      )}
    </div>
  );
}

function StatusPills({ counts }: { counts: ReturnType<typeof statusCounts> }) {
  return (
    <div className="flex items-center gap-1">
      <span className="rounded bg-muted px-1.5 text-[11px] text-muted-foreground">
        {counts.TODO}
      </span>
      <span className="rounded bg-primary/15 px-1.5 text-[11px] text-primary">
        {counts.IN_PROGRESS}
      </span>
      <span className="rounded bg-success/15 px-1.5 text-[11px] text-success">{counts.DONE}</span>
    </div>
  );
}

function TypeMark({ type }: { type: TicketType }) {
  const Icon = type === 'BUG' ? Bug : type === 'STORY' ? Bookmark : CheckSquare;
  const tone =
    type === 'BUG'
      ? 'bg-destructive/15 text-destructive'
      : type === 'STORY'
        ? 'bg-success/15 text-success'
        : 'bg-primary/15 text-primary';
  return (
    <span
      title={TICKET_TYPE_LABEL[type]}
      className={cn('inline-flex size-4 items-center justify-center rounded-sm', tone)}
    >
      <Icon className="size-3" />
      <span className="sr-only">{TYPE_MARK[type]}</span>
    </span>
  );
}

function PriorityIcon({ priority }: { priority: TicketPriority }) {
  const Icon =
    priority === 'CRITICAL'
      ? ChevronsUp
      : priority === 'HIGH'
        ? ChevronUp
        : priority === 'LOW'
          ? ChevronDown
          : Equal;
  const tone =
    priority === 'CRITICAL' || priority === 'HIGH'
      ? 'text-destructive'
      : priority === 'LOW'
        ? 'text-primary'
        : 'text-warning';
  return <Icon className={cn('size-4', tone)} aria-label={priority.toLowerCase()} />;
}
