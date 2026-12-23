'use client';

import { useQuery } from '@tanstack/react-query';
import type { OrganizationReport, ProjectReport, TeamReport } from '@hey/shared-types';
import { useState } from 'react';
import { QueryState } from '@/components/states/query-state';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Select } from '@/components/ui/select';
import { apiRequest } from '@/lib/api-client';
import { useCurrentUser } from '@/lib/current-user';
import { useProjects } from '@/features/projects/api';
import { useTeams } from '@/features/people/api';

async function download(path: string, filename: string) {
  const response = await fetch(path, { credentials: 'same-origin' });
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export function AnalyticsView() {
  const user = useCurrentUser();
  const projects = useProjects({ page: 1, pageSize: 50 });
  const teams = useTeams();
  const [projectKey, setProjectKey] = useState('HEY');
  const [teamId, setTeamId] = useState('');
  const org = useQuery({
    queryKey: ['reports', 'organization'],
    queryFn: async () => (await apiRequest<OrganizationReport>('/reports/organization')).data,
  });
  const project = useQuery({
    queryKey: ['reports', 'project', projectKey],
    queryFn: async () => (await apiRequest<ProjectReport>(`/reports/projects/${projectKey}`)).data,
    enabled: Boolean(projectKey),
  });
  const team = useQuery({
    queryKey: ['reports', 'team', teamId],
    queryFn: async () => (await apiRequest<TeamReport>(`/reports/teams/${teamId}`)).data,
    enabled: Boolean(teamId),
  });
  const employee = useQuery({
    queryKey: ['reports', 'employee', user.id],
    queryFn: async () =>
      (
        await apiRequest<{
          user: { name: string };
          assignedOpen: number;
          completed: number;
          loggedMinutes: number;
          note: string;
        }>(`/reports/employees/${user.id}`)
      ).data,
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <Select
          value={projectKey}
          onChange={(event) => setProjectKey(event.target.value)}
          aria-label="Project"
        >
          {(projects.data?.items ?? []).map((item) => (
            <option key={item.id} value={item.key}>
              {item.key} · {item.name}
            </option>
          ))}
        </Select>
        <Select
          value={teamId}
          onChange={(event) => setTeamId(event.target.value)}
          aria-label="Team"
        >
          <option value="">Choose a team</option>
          {(teams.data ?? []).map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </Select>
        <Button
          variant="outline"
          onClick={() => void download('/api/v1/reports/export?format=csv', 'report.csv')}
        >
          CSV
        </Button>
        <Button
          variant="outline"
          onClick={() => void download('/api/v1/reports/export?format=pdf', 'report.pdf')}
        >
          PDF
        </Button>
      </div>
      <QueryState query={org}>
        {(data) => (
          <Card>
            <CardHeader>
              <CardTitle>Organization</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-2 text-sm md:grid-cols-2">
              <p>Projects: {data.projectCount}</p>
              <p>Open tickets: {data.openTickets}</p>
              <p>Done tickets: {data.doneTickets}</p>
              <p>Overdue: {data.overdueTickets}</p>
              <p>Logged minutes: {data.loggedMinutes}</p>
            </CardContent>
          </Card>
        )}
      </QueryState>
      <QueryState query={project}>
        {(data) => (
          <Card>
            <CardHeader>
              <CardTitle>{data.project.key} report</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-2 text-sm md:grid-cols-2">
              <p>Open: {data.openTickets}</p>
              <p>Done: {data.doneTickets}</p>
              <p>Cycle time (hours): {data.cycleTimeHours ?? '—'}</p>
              <p>Lead time (hours): {data.leadTimeHours ?? '—'}</p>
              <p>Defects: {data.defects}</p>
              <p>
                Estimate vs actual: {data.estimateMinutes} / {data.actualMinutes} min
              </p>
            </CardContent>
          </Card>
        )}
      </QueryState>
      {teamId ? (
        <QueryState query={team}>
          {(data) => (
            <Card>
              <CardHeader>
                <CardTitle>{data.team.name}</CardTitle>
              </CardHeader>
              <CardContent className="space-y-1 text-sm">
                <p>Raw counts only. This is not a ranking.</p>
                {data.members.map((member) => (
                  <p key={member.user.id}>
                    {member.user.name}: {member.assignedOpen} open · {member.completed} done ·{' '}
                    {member.loggedMinutes} min logged
                  </p>
                ))}
              </CardContent>
            </Card>
          )}
        </QueryState>
      ) : null}
      <QueryState query={employee}>
        {(data) => (
          <Card>
            <CardHeader>
              <CardTitle>Your workspace</CardTitle>
            </CardHeader>
            <CardContent className="space-y-1 text-sm">
              <p>
                {data.assignedOpen} open · {data.completed} done · {data.loggedMinutes} min logged
              </p>
              <p className="text-muted-foreground">{data.note}</p>
            </CardContent>
          </Card>
        )}
      </QueryState>
    </div>
  );
}
