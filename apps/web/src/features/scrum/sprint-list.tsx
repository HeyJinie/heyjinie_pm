'use client';

import Link from 'next/link';
import { useState } from 'react';
import { mutationErrorMessage, QueryState } from '@/components/states/query-state';
import { EmptyState } from '@/components/states/states';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/table';
import { useProject } from '@/features/projects/api';
import { useCreateSprint, useProjectSprints, useVisibleSprints } from './api';
import { formatMinutes, SPRINT_STATUS_LABEL } from './format';

export function SprintsHome() {
  const [status, setStatus] = useState('');
  const sprints = useVisibleSprints(status || undefined);
  return (
    <div className="space-y-4">
      <Select
        value={status}
        onChange={(event) => setStatus(event.target.value)}
        className="max-w-xs"
      >
        <option value="">All statuses</option>
        <option value="PLANNED">Planned</option>
        <option value="ACTIVE">Active</option>
        <option value="COMPLETED">Completed</option>
      </Select>
      <QueryState query={sprints}>
        {(items) =>
          items.length === 0 ? (
            <EmptyState
              title="No sprints yet"
              description="Open a project backlog and create the first sprint."
            />
          ) : (
            <SprintTable items={items} showProject />
          )
        }
      </QueryState>
    </div>
  );
}

export function ProjectSprints({ projectKey }: { projectKey: string }) {
  const project = useProject(projectKey);
  const sprints = useProjectSprints(projectKey);
  const create = useCreateSprint(projectKey);
  const canManage = project.data?.permissions.includes('sprints.manage') ?? false;
  const [name, setName] = useState('');
  const [goal, setGoal] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const error = mutationErrorMessage(create.error);

  return (
    <div className="space-y-4">
      {canManage ? (
        <Card>
          <CardHeader>
            <CardTitle>Create sprint</CardTitle>
            <CardDescription>Set a name, goal and dates, then add backlog tickets.</CardDescription>
          </CardHeader>
          <CardContent>
            <form
              className="grid gap-3 md:grid-cols-2"
              onSubmit={(event) => {
                event.preventDefault();
                void create
                  .mutateAsync({
                    name,
                    goal: goal || null,
                    startDate: startDate || null,
                    endDate: endDate || null,
                  })
                  .then(() => {
                    setName('');
                    setGoal('');
                  });
              }}
            >
              <Input
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="Sprint name"
                required
              />
              <Input
                value={goal}
                onChange={(event) => setGoal(event.target.value)}
                placeholder="Sprint goal"
              />
              <Input
                type="date"
                value={startDate}
                onChange={(event) => setStartDate(event.target.value)}
              />
              <Input
                type="date"
                value={endDate}
                onChange={(event) => setEndDate(event.target.value)}
              />
              <div className="md:col-span-2">
                {error ? <Alert>{error}</Alert> : null}
                <Button type="submit" disabled={create.isPending}>
                  Create sprint
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      ) : null}
      <QueryState query={sprints}>
        {(items) =>
          items.length === 0 ? (
            <EmptyState title="No sprints" description="Create a sprint to start planning." />
          ) : (
            <SprintTable items={items} />
          )
        }
      </QueryState>
    </div>
  );
}

function SprintTable({
  items,
  showProject = false,
}: {
  items: {
    id: string;
    name: string;
    status: keyof typeof SPRINT_STATUS_LABEL;
    startDate: string | null;
    endDate: string | null;
    ticketCount: number;
    committedPoints: string;
    committedMinutes: number;
    project: { key: string; name: string };
  }[];
  showProject?: boolean;
}) {
  return (
    <Card>
      <Table>
        <THead>
          <TR>
            {showProject ? <TH>Project</TH> : null}
            <TH>Sprint</TH>
            <TH>Status</TH>
            <TH>Dates</TH>
            <TH>Tickets</TH>
            <TH>Points</TH>
            <TH>Estimate</TH>
          </TR>
        </THead>
        <TBody>
          {items.map((sprint) => (
            <TR key={sprint.id}>
              {showProject ? <TD>{sprint.project.key}</TD> : null}
              <TD>
                <Link
                  href={`/projects/${sprint.project.key}/sprints/${sprint.id}`}
                  className="font-medium hover:underline"
                >
                  {sprint.name}
                </Link>
              </TD>
              <TD>
                <Badge variant={sprint.status === 'ACTIVE' ? 'default' : 'outline'}>
                  {SPRINT_STATUS_LABEL[sprint.status]}
                </Badge>
              </TD>
              <TD>
                {sprint.startDate ?? '—'} → {sprint.endDate ?? '—'}
              </TD>
              <TD>{sprint.ticketCount}</TD>
              <TD>{sprint.committedPoints}</TD>
              <TD>{formatMinutes(sprint.committedMinutes)}</TD>
            </TR>
          ))}
        </TBody>
      </Table>
    </Card>
  );
}
