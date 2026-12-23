'use client';

import Link from 'next/link';
import { QueryState } from '@/components/states/query-state';
import { EmptyState } from '@/components/states/states';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { SystemStatusCard } from '@/features/system/system-status-card';
import { TICKET_PRIORITY_LABEL } from '@/features/tickets/format';
import { formatDateTime } from '@/lib/datetime';
import { useDashboard } from './api';
import type { WorkTicketItem } from '@hey/shared-types';

function TicketRows({ items, empty }: { items: WorkTicketItem[]; empty: string }) {
  if (items.length === 0) {
    return <p className="text-sm text-muted-foreground">{empty}</p>;
  }
  return (
    <ul className="divide-y">
      {items.map((ticket) => (
        <li key={ticket.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
          <div>
            <Link
              href={`/projects/${ticket.project.key}/issues/${ticket.key}`}
              className="font-mono text-sm hover:underline"
            >
              {ticket.key}
            </Link>
            <p className="text-sm">{ticket.title}</p>
          </div>
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <span>{ticket.status.name}</span>
            <Badge variant="outline">{TICKET_PRIORITY_LABEL[ticket.priority]}</Badge>
            <span>{ticket.dueDate ?? 'No due date'}</span>
          </div>
        </li>
      ))}
    </ul>
  );
}

export function DashboardHome() {
  const dashboard = useDashboard();
  return (
    <QueryState query={dashboard}>
      {(data) => (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {[
              { label: 'Assigned to you', value: data.counts.assigned },
              { label: 'Overdue', value: data.counts.overdue },
              { label: 'Due in 7 days', value: data.counts.upcoming },
              { label: 'Active projects', value: data.counts.activeProjects },
            ].map((item) => (
              <Card key={item.label}>
                <CardHeader>
                  <CardDescription>{item.label}</CardDescription>
                  <CardTitle className="text-2xl">{item.value}</CardTitle>
                </CardHeader>
              </Card>
            ))}
          </div>
          <div className="grid gap-4 lg:grid-cols-3">
            <div className="space-y-4 lg:col-span-2">
              <Card>
                <CardHeader>
                  <CardTitle>Assigned tasks</CardTitle>
                  <CardDescription>Open work currently assigned to you.</CardDescription>
                </CardHeader>
                <CardContent>
                  <TicketRows items={data.assigned} empty="Nothing is assigned to you." />
                </CardContent>
              </Card>
              <div className="grid gap-4 md:grid-cols-2">
                <Card>
                  <CardHeader>
                    <CardTitle>Overdue</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <TicketRows items={data.overdue} empty="No overdue assigned tickets." />
                  </CardContent>
                </Card>
                <Card>
                  <CardHeader>
                    <CardTitle>Upcoming deadlines</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <TicketRows items={data.upcoming} empty="No deadlines in the next 7 days." />
                  </CardContent>
                </Card>
              </div>
              <Card>
                <CardHeader>
                  <CardTitle>Recent activity</CardTitle>
                </CardHeader>
                <CardContent>
                  {data.recentActivity.length === 0 ? (
                    <EmptyState
                      title="No recent activity"
                      description="Ticket updates in projects you can see will appear here."
                      className="py-8"
                    />
                  ) : (
                    <ul className="space-y-3">
                      {data.recentActivity.map((item) => (
                        <li key={item.id} className="text-sm">
                          {item.ticketKey ? (
                            <Link
                              href={`/projects/${item.projectKey}/issues/${item.ticketKey}`}
                              className="font-medium hover:underline"
                            >
                              {item.summary}
                            </Link>
                          ) : (
                            <span className="font-medium">{item.summary}</span>
                          )}
                          <p className="text-xs text-muted-foreground">
                            {item.actor?.name ?? 'System'} · {formatDateTime(item.createdAt)}
                          </p>
                        </li>
                      ))}
                    </ul>
                  )}
                </CardContent>
              </Card>
            </div>
            <div className="space-y-4">
              <Card>
                <CardHeader>
                  <CardTitle>Sprint progress</CardTitle>
                </CardHeader>
                <CardContent>
                  {data.sprintProgress.length === 0 ? (
                    <p className="text-sm text-muted-foreground">No active sprints.</p>
                  ) : (
                    <ul className="space-y-3">
                      {data.sprintProgress.map((sprint) => (
                        <li key={sprint.sprintId} className="text-sm">
                          <Link
                            href={`/projects/${sprint.projectKey}/sprints/${sprint.sprintId}`}
                            className="font-medium hover:underline"
                          >
                            {sprint.projectKey} · {sprint.name}
                          </Link>
                          <p className="text-xs text-muted-foreground">
                            {sprint.doneTickets} of {sprint.totalTickets} tickets done ·{' '}
                            {sprint.completedPoints} / {sprint.committedPoints} points
                          </p>
                        </li>
                      ))}
                    </ul>
                  )}
                </CardContent>
              </Card>
              <Card>
                <CardHeader>
                  <CardTitle>Team workload</CardTitle>
                </CardHeader>
                <CardContent>
                  {data.teamWorkload.length === 0 ? (
                    <p className="text-sm text-muted-foreground">You are not on a team yet.</p>
                  ) : (
                    <ul className="space-y-3">
                      {data.teamWorkload.map((team) => (
                        <li key={team.teamId} className="text-sm">
                          <p className="font-medium">{team.teamName}</p>
                          <ul className="mt-1 space-y-1 text-xs text-muted-foreground">
                            {team.members.map((member) => (
                              <li key={member.user.id}>
                                {member.user.name} · {member.openTickets} open
                              </li>
                            ))}
                          </ul>
                        </li>
                      ))}
                    </ul>
                  )}
                </CardContent>
              </Card>
              <Card>
                <CardHeader>
                  <CardTitle>Active projects</CardTitle>
                </CardHeader>
                <CardContent>
                  {data.activeProjects.length === 0 ? (
                    <p className="text-sm text-muted-foreground">No active projects.</p>
                  ) : (
                    <ul className="space-y-2">
                      {data.activeProjects.map((project) => (
                        <li key={project.id}>
                          <Link
                            href={`/projects/${project.key}`}
                            className="text-sm hover:underline"
                          >
                            {project.key} · {project.name}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  )}
                </CardContent>
              </Card>
              <SystemStatusCard />
            </div>
          </div>
        </div>
      )}
    </QueryState>
  );
}
