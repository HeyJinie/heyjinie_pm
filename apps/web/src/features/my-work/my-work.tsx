'use client';

import type { MyWorkTab } from '@hey/shared-types';
import Link from 'next/link';
import { useState } from 'react';
import { QueryState } from '@/components/states/query-state';
import { EmptyState } from '@/components/states/states';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/table';
import { TICKET_PRIORITY_LABEL, TICKET_TYPE_LABEL } from '@/features/tickets/format';
import { cn } from '@/lib/utils';
import { useMyWork, useMyWorkHome } from './api';

const TABS: { id: MyWorkTab; label: string }[] = [
  { id: 'assigned', label: 'Assigned to me' },
  { id: 'reported', label: 'Reported by me' },
  { id: 'watching', label: 'Watching' },
];

export function MyWorkView() {
  const [tab, setTab] = useState<MyWorkTab>('assigned');
  const [page, setPage] = useState(1);
  const work = useMyWork(tab, page);
  const home = useMyWorkHome();

  return (
    <div className="space-y-4">
      <QueryState query={home}>
        {(data) => (
          <div className="grid gap-4 lg:grid-cols-3">
            <Card>
              <div className="p-4">
                <p className="text-sm font-medium">Worklog summary</p>
                <p className="mt-2 text-sm text-muted-foreground">
                  Today {data.worklogSummary.todayMinutes} min · last 7 days{' '}
                  {data.worklogSummary.weekMinutes} min
                </p>
                <p className="text-sm text-muted-foreground">
                  Open estimate {data.worklogSummary.estimateMinutes} min
                </p>
              </div>
            </Card>
            <Card>
              <div className="p-4">
                <p className="text-sm font-medium">Recently viewed</p>
                {data.recentlyViewed.length === 0 ? (
                  <p className="mt-2 text-sm text-muted-foreground">
                    Open a ticket to see it here.
                  </p>
                ) : (
                  <ul className="mt-2 space-y-1">
                    {data.recentlyViewed.map((ticket) => (
                      <li key={ticket.id}>
                        <Link
                          href={`/projects/${ticket.project.key}/issues/${ticket.key}`}
                          className="font-mono text-sm hover:underline"
                        >
                          {ticket.key}
                        </Link>
                        <span className="ml-2 text-sm">{ticket.title}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </Card>
            <Card>
              <div className="p-4">
                <p className="text-sm font-medium">Personal calendar</p>
                {data.calendar.length === 0 ? (
                  <p className="mt-2 text-sm text-muted-foreground">
                    No due dates in the next 30 days.
                  </p>
                ) : (
                  <ul className="mt-2 space-y-1 text-sm">
                    {data.calendar.map((ticket) => (
                      <li key={ticket.id}>
                        <Link
                          href={`/projects/${ticket.project.key}/issues/${ticket.key}`}
                          className="font-mono hover:underline"
                        >
                          {ticket.key}
                        </Link>
                        <span className="ml-2 text-muted-foreground">{ticket.dueDate}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </Card>
          </div>
        )}
      </QueryState>
      <Card>
        <div className="flex flex-wrap gap-1 border-b p-2">
          {TABS.map((item) => (
            <Button
              key={item.id}
              type="button"
              size="sm"
              variant={tab === item.id ? 'default' : 'ghost'}
              className={cn(tab === item.id ? '' : 'text-muted-foreground')}
              onClick={() => {
                setTab(item.id);
                setPage(1);
              }}
            >
              {item.label}
            </Button>
          ))}
        </div>
        <QueryState query={work}>
          {({ items, pagination }) =>
            items.length === 0 ? (
              <EmptyState
                title="No tickets in this list"
                description="Open work assigned to you, reported by you, or watched by you will appear here."
              />
            ) : (
              <>
                <Table>
                  <THead>
                    <TR>
                      <TH>Key</TH>
                      <TH>Title</TH>
                      <TH>Project</TH>
                      <TH>Type</TH>
                      <TH>Status</TH>
                      <TH>Priority</TH>
                      <TH>Due</TH>
                    </TR>
                  </THead>
                  <TBody>
                    {items.map((ticket) => (
                      <TR key={ticket.id}>
                        <TD>
                          <Link
                            href={`/projects/${ticket.project.key}/issues/${ticket.key}`}
                            className="font-mono text-sm hover:underline"
                          >
                            {ticket.key}
                          </Link>
                        </TD>
                        <TD>{ticket.title}</TD>
                        <TD>{ticket.project.key}</TD>
                        <TD>{TICKET_TYPE_LABEL[ticket.type]}</TD>
                        <TD>{ticket.status.name}</TD>
                        <TD>{TICKET_PRIORITY_LABEL[ticket.priority]}</TD>
                        <TD>{ticket.dueDate ?? '—'}</TD>
                      </TR>
                    ))}
                  </TBody>
                </Table>
                {pagination.totalPages > 1 ? (
                  <div className="flex items-center justify-end gap-2 border-t p-3">
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={page <= 1}
                      onClick={() => setPage((value) => value - 1)}
                    >
                      Previous
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={page >= pagination.totalPages}
                      onClick={() => setPage((value) => value + 1)}
                    >
                      Next
                    </Button>
                  </div>
                ) : null}
              </>
            )
          }
        </QueryState>
      </Card>
    </div>
  );
}
