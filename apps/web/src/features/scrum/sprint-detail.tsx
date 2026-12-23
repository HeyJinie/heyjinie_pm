'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import type { SprintReport } from '@hey/shared-types';
import { useState } from 'react';
import { apiRequest } from '@/lib/api-client';
import { mutationErrorMessage, QueryState } from '@/components/states/query-state';
import { EmptyState } from '@/components/states/states';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/table';
import { formatDateTime } from '@/lib/datetime';
import { TICKET_PRIORITY_LABEL, TICKET_TYPE_LABEL } from '@/features/tickets/format';
import {
  useBacklog,
  useCompleteSprint,
  useProjectSprints,
  useRemoveSprintTicket,
  useSprint,
  useStartSprint,
  useUpdateSprint,
} from './api';
import { formatMinutes, SPRINT_STATUS_LABEL } from './format';

export function SprintDetailView({ sprintId }: { sprintId: string }) {
  const sprint = useSprint(sprintId);
  return (
    <QueryState query={sprint}>
      {(data) => <SprintDetailBody sprintId={sprintId} data={data} />}
    </QueryState>
  );
}

function SprintDetailBody({
  sprintId,
  data,
}: {
  sprintId: string;
  data: NonNullable<ReturnType<typeof useSprint>['data']>;
}) {
  const canManage = data.permissions.includes('sprints.manage') && data.status !== 'COMPLETED';
  const start = useStartSprint(sprintId);
  const complete = useCompleteSprint(sprintId);
  const update = useUpdateSprint(sprintId);
  const remove = useRemoveSprintTicket(sprintId);
  const planned = useProjectSprints(data.project.key, 'PLANNED');
  const backlog = useBacklog(data.project.key, {});
  const report = useQuery({
    queryKey: ['sprints', 'report', sprintId],
    queryFn: async () => (await apiRequest<SprintReport>(`/sprints/${sprintId}/report`)).data,
  });
  const [capacity, setCapacity] = useState(
    data.capacity.overridden ? String(data.capacity.capacityMinutes) : '',
  );
  const [incompleteAction, setIncompleteAction] = useState<'backlog' | 'next_sprint'>('backlog');
  const [nextSprintId, setNextSprintId] = useState('');
  const error =
    mutationErrorMessage(start.error) ??
    mutationErrorMessage(complete.error) ??
    mutationErrorMessage(update.error) ??
    mutationErrorMessage(remove.error);

  return (
    <div className="space-y-4">
      <Button variant="ghost" size="sm" asChild>
        <Link href={`/projects/${data.project.key}/sprints`}>All sprints</Link>
      </Button>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="font-mono text-sm text-muted-foreground">{data.project.key}</p>
          <h1 className="text-2xl font-semibold tracking-tight">{data.name}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{data.goal ?? 'No sprint goal.'}</p>
        </div>
        <Badge variant={data.status === 'ACTIVE' ? 'default' : 'outline'}>
          {SPRINT_STATUS_LABEL[data.status]}
        </Badge>
      </div>
      {error ? <Alert>{error}</Alert> : null}
      {data.capacity.overCapacity ? (
        <Alert>
          Committed estimates exceed capacity. Reduce scope or raise the capacity override.
        </Alert>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle>Plan</CardTitle>
            <CardDescription>
              {data.startDate ?? 'No start'} → {data.endDate ?? 'No end'}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <p>Committed points: {data.capacity.committedPoints}</p>
            <p>Committed estimate: {formatMinutes(data.capacity.committedMinutes)}</p>
            <p>Capacity: {formatMinutes(data.capacity.capacityMinutes)}</p>
            <p>Working days in range: {data.capacity.workingDayCount}</p>
            {canManage ? (
              <form
                className="flex gap-2"
                onSubmit={(event) => {
                  event.preventDefault();
                  void update.mutateAsync({
                    capacityMinutes: capacity === '' ? null : Number(capacity),
                  });
                }}
              >
                <Input
                  value={capacity}
                  onChange={(event) => setCapacity(event.target.value)}
                  placeholder="Capacity minutes"
                  inputMode="numeric"
                />
                <Button type="submit" size="sm" variant="outline">
                  Save
                </Button>
              </form>
            ) : null}
          </CardContent>
        </Card>
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Capacity assumptions</CardTitle>
            <CardDescription>Historical velocity is not treated as a forecast.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            {data.capacity.assumptions.map((line) => (
              <p key={line}>{line}</p>
            ))}
            <ul className="divide-y">
              {data.capacity.members.map((member) => (
                <li key={member.user.id} className="flex justify-between py-1">
                  <span>{member.user.name}</span>
                  <span>{formatMinutes(member.availableMinutes)}</span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </div>

      {canManage && data.status === 'PLANNED' ? (
        <Button onClick={() => void start.mutateAsync()} disabled={start.isPending}>
          Start sprint
        </Button>
      ) : null}

      {canManage && data.status === 'ACTIVE' ? (
        <Card>
          <CardHeader>
            <CardTitle>Complete sprint</CardTitle>
            <CardDescription>
              Incomplete tickets return to the backlog or move to another planned sprint. Membership
              history is kept.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            <Select
              value={incompleteAction}
              onChange={(event) =>
                setIncompleteAction(event.target.value as 'backlog' | 'next_sprint')
              }
            >
              <option value="backlog">Return incomplete tickets to the backlog</option>
              <option value="next_sprint">Move incomplete tickets to a planned sprint</option>
            </Select>
            {incompleteAction === 'next_sprint' ? (
              <Select
                value={nextSprintId}
                onChange={(event) => setNextSprintId(event.target.value)}
              >
                <option value="">Choose planned sprint</option>
                {(planned.data ?? [])
                  .filter((sprint) => sprint.id !== data.id)
                  .map((sprint) => (
                    <option key={sprint.id} value={sprint.id}>
                      {sprint.name}
                    </option>
                  ))}
              </Select>
            ) : null}
            <Button
              onClick={() =>
                void complete.mutateAsync({
                  incompleteAction,
                  nextSprintId: incompleteAction === 'next_sprint' ? nextSprintId : undefined,
                })
              }
              disabled={complete.isPending || (incompleteAction === 'next_sprint' && !nextSprintId)}
            >
              Complete sprint
            </Button>
          </CardContent>
        </Card>
      ) : null}

      {data.summary ? <Alert variant="success">{data.summary}</Alert> : null}

      <Card>
        <CardHeader>
          <CardTitle>Sprint tickets</CardTitle>
          <CardDescription>
            {data.tickets.length} tickets · {backlog.data?.length ?? 0} remaining on the backlog
          </CardDescription>
        </CardHeader>
        <CardContent>
          {data.tickets.length === 0 ? (
            <EmptyState
              title="No tickets in this sprint"
              description="Move items from the backlog."
            />
          ) : (
            <Table>
              <THead>
                <TR>
                  <TH>Key</TH>
                  <TH>Title</TH>
                  <TH>Type</TH>
                  <TH>Status</TH>
                  <TH>Priority</TH>
                  <TH>Points</TH>
                  <TH>Estimate</TH>
                  {canManage ? <TH> </TH> : null}
                </TR>
              </THead>
              <TBody>
                {data.tickets.map((ticket) => (
                  <TR key={ticket.id}>
                    <TD>
                      <Link
                        href={`/projects/${data.project.key}/issues/${ticket.key}`}
                        className="font-mono text-sm hover:underline"
                      >
                        {ticket.key}
                      </Link>
                    </TD>
                    <TD>{ticket.title}</TD>
                    <TD>{TICKET_TYPE_LABEL[ticket.type]}</TD>
                    <TD>{ticket.status.name}</TD>
                    <TD>{TICKET_PRIORITY_LABEL[ticket.priority]}</TD>
                    <TD>{ticket.storyPoints ?? '—'}</TD>
                    <TD>
                      {ticket.estimateMinutes == null ? '—' : formatMinutes(ticket.estimateMinutes)}
                    </TD>
                    {canManage ? (
                      <TD>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => void remove.mutateAsync(ticket.id)}
                        >
                          Remove
                        </Button>
                      </TD>
                    ) : null}
                  </TR>
                ))}
              </TBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {report.data ? (
        <Card>
          <CardHeader>
            <CardTitle>Sprint report</CardTitle>
            <CardDescription>
              Velocity {report.data.velocityPoints} · {report.data.commitmentVsCompletion}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <p className="mb-2 text-sm">
              Carryover {report.data.carryoverCount} · scope +{report.data.scopeAdded} / −
              {report.data.scopeRemoved}
            </p>
            <p className="mb-1 text-xs font-medium uppercase text-muted-foreground">Burndown</p>
            <ul className="mb-3 space-y-1 text-sm">
              {report.data.burndown.map((point) => (
                <li key={`down-${point.date}`}>
                  {point.date}: remaining {point.remainingPoints} pts · completed{' '}
                  {point.completedPoints} pts
                </li>
              ))}
            </ul>
            <p className="mb-1 text-xs font-medium uppercase text-muted-foreground">Burnup</p>
            <ul className="space-y-1 text-sm">
              {report.data.burnup.map((point) => (
                <li key={`up-${point.date}`}>
                  {point.date}: completed {point.completedPoints} pts
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      ) : null}

      {data.scopeEvents.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>Scope changes</CardTitle>
            <CardDescription>Recorded after the sprint started.</CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="space-y-2 text-sm">
              {data.scopeEvents.map((event) => (
                <li key={event.id}>
                  {event.actor?.name ?? 'Someone'} {event.type === 'ADDED' ? 'added' : 'removed'}{' '}
                  {event.ticket.key} · {formatDateTime(event.createdAt)}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
