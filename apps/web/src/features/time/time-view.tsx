'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ActiveTimerItem, TimesheetReport } from '@hey/shared-types';
import { useState } from 'react';
import { mutationErrorMessage, QueryState } from '@/components/states/query-state';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { DurationInput } from '@/components/ui/duration-input';
import { Input } from '@/components/ui/input';
import { apiRequest } from '@/lib/api-client';
import { calendarDate } from '@/lib/datetime';
import { durationError, formatMinutes, toMinutes, type DurationUnit } from '@/lib/duration';

/** Organization calendar day (not UTC), so 'today' is right after midnight in Pakistan. */
const isoDate = (offsetDays = 0) => calendarDate(offsetDays);

export function TimeView() {
  const client = useQueryClient();
  const [from, setFrom] = useState(isoDate(-6));
  const [to, setTo] = useState(isoDate());
  const [ticketKey, setTicketKey] = useState('');
  const [amount, setAmount] = useState('30');
  const [unit, setUnit] = useState<DurationUnit>('minutes');
  const [description, setDescription] = useState('');
  const [error, setError] = useState<string | null>(null);
  const timer = useQuery({
    queryKey: ['timer'],
    queryFn: async () => (await apiRequest<ActiveTimerItem | null>('/timers/current')).data,
  });
  const timesheet = useQuery({
    queryKey: ['timesheets', from, to],
    queryFn: async () =>
      (await apiRequest<TimesheetReport>(`/timesheets?from=${from}&to=${to}`)).data,
  });
  const start = useMutation({
    mutationFn: async () => {
      const ticket = (await apiRequest<{ id: string }>(`/tickets/${ticketKey}`)).data;
      return apiRequest('/timers/start', { method: 'POST', body: { ticketId: ticket.id } });
    },
    onSuccess: async () => client.invalidateQueries({ queryKey: ['timer'] }),
  });
  const stop = useMutation({
    mutationFn: async () => apiRequest('/timers/stop', { method: 'POST' }),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ['timer'] });
      await client.invalidateQueries({ queryKey: ['timesheets'] });
    },
  });
  const log = useMutation({
    mutationFn: async () => {
      const ticket = (await apiRequest<{ id: string }>(`/tickets/${ticketKey}`)).data;
      return apiRequest('/worklogs', {
        method: 'POST',
        body: {
          ticketId: ticket.id,
          startedAt: new Date().toISOString(),
          minutes: toMinutes(amount, unit),
          description,
        },
      });
    },
    onSuccess: async () => client.invalidateQueries({ queryKey: ['timesheets'] }),
  });

  return (
    <div className="space-y-4">
      {error ? <Alert>{error}</Alert> : null}
      <Card>
        <CardHeader>
          <CardTitle>Timer</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <QueryState query={timer}>
            {(current) =>
              current ? (
                <p className="text-sm">
                  Running on {current.ticket.key} · {current.elapsedMinutes} min
                </p>
              ) : (
                <p className="text-sm text-muted-foreground">No timer running.</p>
              )
            }
          </QueryState>
          <div className="flex flex-wrap gap-2">
            <Input
              value={ticketKey}
              onChange={(event) => setTicketKey(event.target.value.trim().toUpperCase())}
              placeholder="Ticket, e.g. HEY-101"
              aria-label="Ticket key"
              className="w-44"
            />
            <Button
              disabled={!ticketKey}
              onClick={() =>
                void start.mutateAsync().catch((err) => setError(mutationErrorMessage(err)))
              }
            >
              Start
            </Button>
            <Button
              variant="outline"
              onClick={() =>
                void stop.mutateAsync().catch((err) => setError(mutationErrorMessage(err)))
              }
            >
              Stop
            </Button>
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Manual worklog</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          <DurationInput
            value={amount}
            unit={unit}
            onValueChange={setAmount}
            onUnitChange={setUnit}
          />
          <Input
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="What did you do?"
            aria-label="Description"
            className="w-64"
          />
          <Button
            disabled={!ticketKey}
            title={ticketKey ? undefined : 'Enter a ticket key above first'}
            onClick={() => {
              const problem = durationError(amount, unit);
              if (problem) {
                setError(problem);
                return;
              }
              setError(null);
              void log.mutateAsync().catch((err) => setError(mutationErrorMessage(err)));
            }}
          >
            Log time
          </Button>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Timesheet</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                setFrom(isoDate());
                setTo(isoDate());
              }}
            >
              Today
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                setFrom(isoDate(-6));
                setTo(isoDate());
              }}
            >
              This week
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                setFrom(isoDate(-29));
                setTo(isoDate());
              }}
            >
              This month
            </Button>
            <Input type="date" value={from} onChange={(event) => setFrom(event.target.value)} />
            <Input type="date" value={to} onChange={(event) => setTo(event.target.value)} />
            <Button
              variant="outline"
              onClick={() => {
                void fetch(`/api/v1/timesheets.csv?from=${from}&to=${to}`, {
                  credentials: 'same-origin',
                })
                  .then((response) => response.blob())
                  .then((blob) => {
                    const url = URL.createObjectURL(blob);
                    const link = document.createElement('a');
                    link.href = url;
                    link.download = 'timesheet.csv';
                    link.click();
                    URL.revokeObjectURL(url);
                  });
              }}
            >
              Download CSV
            </Button>
          </div>
          <QueryState query={timesheet}>
            {(report) => (
              <ul className="space-y-1 text-sm">
                <li>Total {formatMinutes(report.totalMinutes)}</li>
                {report.rows.map((row) => (
                  <li key={`${row.user.id}-${row.date}`}>
                    {row.date} · {row.user.name} · {formatMinutes(row.minutes)} logged · estimate{' '}
                    {formatMinutes(row.estimateMinutes)}
                  </li>
                ))}
              </ul>
            )}
          </QueryState>
        </CardContent>
      </Card>
    </div>
  );
}
