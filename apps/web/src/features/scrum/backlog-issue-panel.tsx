'use client';

import { useQueryClient } from '@tanstack/react-query';
import type { SprintDetail, StatusCategory, TicketPriority } from '@hey/shared-types';
import { X } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { mutationErrorMessage, QueryState } from '@/components/states/query-state';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { UserAvatar } from '@/features/people/user-avatar';
import {
  useAssignTicket,
  useTicket,
  useTransitionTicket,
  useUpdateTicket,
  useWorkflow,
} from '@/features/tickets/api';
import { TICKET_PRIORITY_LABEL } from '@/features/tickets/format';
import { useCurrentUser } from '@/lib/current-user';
import { cn } from '@/lib/utils';
import { scrumKeys } from './api';
import { MODE_LABEL } from './backlog-model';
import { findModePath } from './board-modes';

export function BacklogIssuePanel({
  ticketKey,
  projectKey,
  sprints,
  currentSprintId,
  members,
  canManageSprints,
  onClose,
  onSprintChange,
}: {
  ticketKey: string;
  projectKey: string;
  sprints: SprintDetail[];
  currentSprintId: string | null;
  members: { id: string; name: string; avatarUrl: string | null }[];
  canManageSprints: boolean;
  onClose: () => void;
  onSprintChange: (ticketId: string, sprintId: string | null) => Promise<void>;
}) {
  const ticket = useTicket(ticketKey);
  return (
    <aside className="flex w-full shrink-0 flex-col border-l bg-card lg:w-[22rem]">
      <QueryState query={ticket}>
        {(data) => (
          <IssuePanelBody
            key={`${data.key}:${data.updatedAt}`}
            ticketKey={data.key}
            projectKey={projectKey}
            sprints={sprints}
            currentSprintId={currentSprintId}
            members={members}
            canManageSprints={canManageSprints}
            onClose={onClose}
            onSprintChange={onSprintChange}
          />
        )}
      </QueryState>
    </aside>
  );
}

function IssuePanelBody({
  ticketKey,
  projectKey,
  sprints,
  currentSprintId,
  members,
  canManageSprints,
  onClose,
  onSprintChange,
}: {
  ticketKey: string;
  projectKey: string;
  sprints: SprintDetail[];
  currentSprintId: string | null;
  members: { id: string; name: string; avatarUrl: string | null }[];
  canManageSprints: boolean;
  onClose: () => void;
  onSprintChange: (ticketId: string, sprintId: string | null) => Promise<void>;
}) {
  const ticket = useTicket(ticketKey);
  const data = ticket.data!;
  const workflow = useWorkflow(projectKey);
  const update = useUpdateTicket(data.key);
  const assign = useAssignTicket(data.key);
  const transition = useTransitionTicket(data.key);
  const user = useCurrentUser();
  const client = useQueryClient();
  const [title, setTitle] = useState(data.title);
  const [description, setDescription] = useState(data.description ?? '');
  const [points, setPoints] = useState(data.storyPoints ?? '');
  const [error, setError] = useState<string | null>(null);
  const canUpdate = data.permissions.includes('tickets.update');
  const canAssign = data.permissions.includes('tickets.assign');
  const canTransition = data.permissions.includes('tickets.transition');

  async function refresh() {
    await Promise.all([
      client.invalidateQueries({ queryKey: ['backlog', projectKey] }),
      client.invalidateQueries({ queryKey: scrumKeys.openSprints(projectKey) }),
      client.invalidateQueries({ queryKey: ['board', projectKey] }),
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

  async function moveMode(category: StatusCategory) {
    if (!workflow.data || data.status.category === category) return;
    const statuses = new Map(workflow.data.statuses.map((status) => [status.id, status]));
    const path = findModePath(data.status.id, category, statuses, workflow.data.transitions);
    if (!path || path.length === 0) {
      setError('That move is not allowed from the current status.');
      return;
    }
    await run(async () => {
      for (const step of path) {
        await transition.mutateAsync({ toStatusId: step.toStatusId });
      }
    });
  }

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-start justify-between gap-2 border-b px-4 py-3">
        <div>
          <Link
            href={`/projects/${projectKey}/issues/${data.key}`}
            className="font-mono text-xs text-muted-foreground hover:underline"
          >
            {data.key}
          </Link>
          {canUpdate ? (
            <Input
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              onBlur={() => {
                if (title.trim() && title.trim() !== data.title) {
                  void run(() => update.mutateAsync({ title: title.trim() }));
                }
              }}
              className="mt-1 h-auto border-0 px-0 text-base font-semibold shadow-none"
              aria-label="Issue title"
            />
          ) : (
            <h2 className="mt-1 text-base font-semibold">{data.title}</h2>
          )}
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={onClose}
          aria-label="Close issue"
        >
          <X />
        </Button>
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4">
        {error ? <Alert>{error}</Alert> : null}

        <label className="block text-xs font-medium text-muted-foreground">
          Status
          <select
            className={cn(
              'mt-1 h-8 w-full rounded-md border px-2 text-xs font-semibold uppercase',
              data.status.category === 'IN_PROGRESS' && 'bg-primary/10 text-primary',
              data.status.category === 'DONE' && 'bg-success/15 text-success',
              data.status.category === 'TODO' && 'bg-muted text-muted-foreground',
            )}
            value={data.status.category}
            disabled={!canTransition}
            onChange={(event) => void moveMode(event.target.value as StatusCategory)}
          >
            <option value="TODO">{MODE_LABEL.TODO}</option>
            <option value="IN_PROGRESS">{MODE_LABEL.IN_PROGRESS}</option>
            <option value="DONE">{MODE_LABEL.DONE}</option>
          </select>
        </label>

        <div>
          <p className="text-xs font-medium text-muted-foreground">Description</p>
          {canUpdate ? (
            <Textarea
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              onBlur={() => {
                if ((data.description ?? '') !== description) {
                  void run(() => update.mutateAsync({ description }));
                }
              }}
              className="mt-1 min-h-28"
              placeholder="Add a description"
            />
          ) : (
            <p className="mt-1 text-sm">{data.description || 'No description.'}</p>
          )}
        </div>

        <div className="space-y-3 rounded-lg border p-3">
          <p className="text-sm font-medium">Details</p>
          <label className="block text-xs text-muted-foreground">
            Assignee
            <select
              className="mt-1 h-8 w-full rounded-md border bg-card px-2 text-sm"
              value={data.assignee?.id ?? ''}
              disabled={!canAssign}
              onChange={(event) => void run(() => assign.mutateAsync(event.target.value || null))}
            >
              <option value="">Unassigned</option>
              {members.map((member) => (
                <option key={member.id} value={member.id}>
                  {member.name}
                </option>
              ))}
            </select>
          </label>
          {canAssign && data.assignee?.id !== user.id ? (
            <button
              type="button"
              className="text-sm text-primary hover:underline"
              onClick={() => void run(() => assign.mutateAsync(user.id))}
            >
              Assign to me
            </button>
          ) : null}
          {data.assignee ? (
            <div className="flex items-center gap-2 text-sm">
              <UserAvatar name={data.assignee.name} src={data.assignee.avatarUrl} size="sm" />
              {data.assignee.name}
            </div>
          ) : null}

          <div>
            <p className="text-xs text-muted-foreground">Labels</p>
            <p className="mt-1 text-sm">
              {data.labels.length ? data.labels.map((label) => label.name).join(', ') : 'None'}
            </p>
          </div>

          <label className="block text-xs text-muted-foreground">
            Sprint
            <select
              className="mt-1 h-8 w-full rounded-md border bg-card px-2 text-sm"
              value={currentSprintId ?? ''}
              disabled={!canManageSprints}
              onChange={(event) =>
                void run(() => onSprintChange(data.id, event.target.value || null))
              }
            >
              <option value="">Backlog</option>
              {sprints.map((sprint) => (
                <option key={sprint.id} value={sprint.id}>
                  {sprint.name}
                </option>
              ))}
            </select>
          </label>

          <label className="block text-xs text-muted-foreground">
            Priority
            <select
              className="mt-1 h-8 w-full rounded-md border bg-card px-2 text-sm"
              value={data.priority}
              disabled={!canUpdate}
              onChange={(event) =>
                void run(() =>
                  update.mutateAsync({ priority: event.target.value as TicketPriority }),
                )
              }
            >
              {Object.entries(TICKET_PRIORITY_LABEL).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>

          <label className="block text-xs text-muted-foreground">
            Story Points
            <Input
              value={points}
              disabled={!canUpdate}
              onChange={(event) => setPoints(event.target.value)}
              onBlur={() => {
                const next = points.trim() === '' ? null : Number(points);
                if (next !== null && Number.isNaN(next)) return;
                if (String(data.storyPoints ?? '') !== String(next ?? '')) {
                  void run(() => update.mutateAsync({ storyPoints: next }));
                }
              }}
              className="mt-1 h-8"
            />
          </label>
        </div>
      </div>
    </div>
  );
}
