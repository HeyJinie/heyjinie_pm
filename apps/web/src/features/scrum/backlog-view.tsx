'use client';

import type { BacklogTicketItem } from '@hey/shared-types';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { mutationErrorMessage, QueryState } from '@/components/states/query-state';
import { EmptyState } from '@/components/states/states';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/table';
import { useProject } from '@/features/projects/api';
import { TICKET_PRIORITY_LABEL, TICKET_TYPE_LABEL } from '@/features/tickets/format';
import {
  useBacklog,
  useBacklogOverview,
  useMoveBacklogTickets,
  useProjectSprints,
  useReorderBacklog,
} from './api';
import { formatMinutes } from './format';

export function BacklogHome() {
  const overview = useBacklogOverview();
  const [project, setProject] = useState('');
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
                  {item.key} · {item.name} ({item.backlogCount})
                </option>
              ))}
            </Select>
            {project ? (
              <BacklogView projectKey={project} />
            ) : (
              <EmptyState
                title="Choose a project"
                description="The backlog is ranked per project. Pick one to plan work."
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
  const [q, setQ] = useState('');
  const [type, setType] = useState('');
  const [priority, setPriority] = useState('');
  const [groupByEpic, setGroupByEpic] = useState(true);
  const backlog = useBacklog(projectKey, {
    q: q || undefined,
    type: type || undefined,
    priority: priority || undefined,
  });
  const sprints = useProjectSprints(projectKey);
  const reorder = useReorderBacklog(projectKey);
  const move = useMoveBacklogTickets(projectKey);
  const [selected, setSelected] = useState<string[]>([]);
  const [sprintId, setSprintId] = useState('');
  const [dragId, setDragId] = useState<string | null>(null);
  const canManage = project.data?.permissions.includes('sprints.manage') ?? false;
  const openSprints = (sprints.data ?? []).filter((sprint) => sprint.status !== 'COMPLETED');
  const error = mutationErrorMessage(reorder.error) ?? mutationErrorMessage(move.error);

  const groups = useMemo(() => {
    const items = backlog.data ?? [];
    if (!groupByEpic) return [{ key: 'all', title: 'Backlog', items }];
    const map = new Map<string, { key: string; title: string; items: BacklogTicketItem[] }>();
    for (const item of items) {
      const key = item.epic?.id ?? 'none';
      const title = item.epic ? `${item.epic.key} ${item.epic.title}` : 'No epic';
      const group = map.get(key) ?? { key, title, items: [] };
      group.items.push(item);
      map.set(key, group);
    }
    return [...map.values()];
  }, [backlog.data, groupByEpic]);

  async function moveRank(ticketId: string, direction: -1 | 1) {
    const ids = (backlog.data ?? []).map((item) => item.id);
    const index = ids.indexOf(ticketId);
    const next = index + direction;
    if (index < 0 || next < 0 || next >= ids.length) return;
    const swapped = [...ids];
    [swapped[index], swapped[next]] = [swapped[next]!, swapped[index]!];
    await reorder.mutateAsync(swapped);
  }

  async function dropOn(targetId: string) {
    if (!dragId || dragId === targetId) return;
    const ids = (backlog.data ?? []).map((item) => item.id);
    const from = ids.indexOf(dragId);
    const to = ids.indexOf(targetId);
    if (from < 0 || to < 0) return;
    const next = [...ids];
    next.splice(from, 1);
    next.splice(to, 0, dragId);
    setDragId(null);
    await reorder.mutateAsync(next);
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Backlog</h2>
          <p className="text-sm text-muted-foreground">
            Ranked work that is not in a planned or active sprint. Story points stay separate from
            hour estimates.
          </p>
        </div>
        {canManage ? (
          <Button asChild variant="outline">
            <Link href={`/projects/${projectKey}/sprints`}>Plan a sprint</Link>
          </Button>
        ) : null}
      </div>
      {error ? <Alert>{error}</Alert> : null}
      <Card>
        <div className="flex flex-wrap gap-3 border-b p-3">
          <Input
            value={q}
            onChange={(event) => setQ(event.target.value)}
            placeholder="Search by key or title"
            className="max-w-xs"
          />
          <Select value={type} onChange={(event) => setType(event.target.value)}>
            <option value="">All types</option>
            {Object.entries(TICKET_TYPE_LABEL).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
          <Select value={priority} onChange={(event) => setPriority(event.target.value)}>
            <option value="">All priorities</option>
            {Object.entries(TICKET_PRIORITY_LABEL).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={groupByEpic}
              onChange={(event) => setGroupByEpic(event.target.checked)}
            />
            Group by epic
          </label>
        </div>
        {canManage ? (
          <div className="flex flex-wrap items-center gap-2 border-b p-3">
            <Select value={sprintId} onChange={(event) => setSprintId(event.target.value)}>
              <option value="">Move selected to sprint</option>
              {openSprints.map((sprint) => (
                <option key={sprint.id} value={sprint.id}>
                  {sprint.name} ({sprint.status.toLowerCase()})
                </option>
              ))}
            </Select>
            <Button
              size="sm"
              disabled={!sprintId || selected.length === 0 || move.isPending}
              onClick={() =>
                void move.mutateAsync({ ticketIds: selected, sprintId }).then(() => setSelected([]))
              }
            >
              Move {selected.length || ''}
            </Button>
          </div>
        ) : null}
        <QueryState query={backlog}>
          {(items) =>
            items.length === 0 ? (
              <EmptyState
                title="Backlog is empty"
                description="Create a ticket or complete a sprint to see work here."
              />
            ) : (
              <div className="divide-y">
                {groups.map((group) => (
                  <div key={group.key}>
                    {groupByEpic ? (
                      <p className="bg-muted/40 px-3 py-2 text-sm font-medium">{group.title}</p>
                    ) : null}
                    <Table>
                      <THead>
                        <TR>
                          {canManage ? <TH> </TH> : null}
                          <TH>Key</TH>
                          <TH>Title</TH>
                          <TH>Type</TH>
                          <TH>Priority</TH>
                          <TH>Points</TH>
                          <TH>Estimate</TH>
                          <TH>Assignee</TH>
                          {canManage ? <TH>Rank</TH> : null}
                        </TR>
                      </THead>
                      <TBody>
                        {group.items.map((ticket) => (
                          <TR
                            key={ticket.id}
                            draggable={canManage}
                            onDragStart={() => setDragId(ticket.id)}
                            onDragOver={(event) => event.preventDefault()}
                            onDrop={() => void dropOn(ticket.id)}
                          >
                            {canManage ? (
                              <TD>
                                <input
                                  type="checkbox"
                                  checked={selected.includes(ticket.id)}
                                  onChange={(event) =>
                                    setSelected((current) =>
                                      event.target.checked
                                        ? [...current, ticket.id]
                                        : current.filter((id) => id !== ticket.id),
                                    )
                                  }
                                  aria-label={`Select ${ticket.key}`}
                                />
                              </TD>
                            ) : null}
                            <TD>
                              <Link
                                href={`/projects/${projectKey}/issues/${ticket.key}`}
                                className="font-mono text-sm hover:underline"
                              >
                                {ticket.key}
                              </Link>
                            </TD>
                            <TD>{ticket.title}</TD>
                            <TD>{TICKET_TYPE_LABEL[ticket.type]}</TD>
                            <TD>
                              <Badge variant="outline">
                                {TICKET_PRIORITY_LABEL[ticket.priority]}
                              </Badge>
                            </TD>
                            <TD>{ticket.storyPoints ?? '—'}</TD>
                            <TD>
                              {ticket.estimateMinutes == null
                                ? '—'
                                : formatMinutes(ticket.estimateMinutes)}
                            </TD>
                            <TD>{ticket.assignee?.name ?? 'Unassigned'}</TD>
                            {canManage ? (
                              <TD>
                                <div className="flex gap-1">
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    onClick={() => void moveRank(ticket.id, -1)}
                                  >
                                    Up
                                  </Button>
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    onClick={() => void moveRank(ticket.id, 1)}
                                  >
                                    Down
                                  </Button>
                                </div>
                              </TD>
                            ) : null}
                          </TR>
                        ))}
                      </TBody>
                    </Table>
                  </div>
                ))}
              </div>
            )
          }
        </QueryState>
      </Card>
    </div>
  );
}
