'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { TicketGithubLinkItem, WorklogItem } from '@hey/shared-types';
import { useState } from 'react';
import { mutationErrorMessage } from '@/components/states/query-state';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { DurationInput } from '@/components/ui/duration-input';
import { Input } from '@/components/ui/input';
import { apiRequest } from '@/lib/api-client';
import { durationError, formatMinutes, toMinutes, type DurationUnit } from '@/lib/duration';

export function TicketExtras({ ticketKey, ticketId }: { ticketKey: string; ticketId: string }) {
  const client = useQueryClient();
  const [amount, setAmount] = useState('30');
  const [unit, setUnit] = useState<DurationUnit>('minutes');
  const [description, setDescription] = useState('');
  const [linkKind, setLinkKind] = useState('branch');
  const [linkTitle, setLinkTitle] = useState('');
  const [linkId, setLinkId] = useState('');
  const [error, setError] = useState<string | null>(null);
  const worklogs = useQuery({
    queryKey: ['worklogs', ticketKey],
    queryFn: async () => (await apiRequest<WorklogItem[]>(`/tickets/${ticketKey}/worklogs`)).data,
  });
  const github = useQuery({
    queryKey: ['github', ticketKey],
    queryFn: async () =>
      (await apiRequest<TicketGithubLinkItem[]>(`/tickets/${ticketKey}/github`)).data,
  });
  const log = useMutation({
    mutationFn: async () =>
      apiRequest('/worklogs', {
        method: 'POST',
        body: {
          ticketId,
          startedAt: new Date().toISOString(),
          minutes: toMinutes(amount, unit),
          description,
        },
      }),
    onSuccess: async () => client.invalidateQueries({ queryKey: ['worklogs', ticketKey] }),
  });

  return (
    <>
      {error ? <Alert>{error}</Alert> : null}
      <Card>
        <CardHeader>
          <CardTitle>Time</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-sm">
          <div className="flex flex-wrap gap-2">
            <DurationInput
              value={amount}
              unit={unit}
              onValueChange={setAmount}
              onUnitChange={setUnit}
            />
            <Input
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="Worklog note"
            />
            <Button
              size="sm"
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
              Log
            </Button>
          </div>
          <ul className="space-y-1">
            {(worklogs.data ?? []).map((item) => (
              <li key={item.id}>
                {item.user.name} · {formatMinutes(item.minutes)} · {item.description}
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>GitHub</CardTitle>
        </CardHeader>
        <CardContent className="space-y-1 text-sm">
          {(github.data ?? []).length === 0 ? <p>No linked commits or pull requests.</p> : null}
          {(github.data ?? []).map((item) => (
            <p key={item.id}>
              {item.kind} · {item.title} {item.state ? `· ${item.state}` : ''}
            </p>
          ))}
          <form
            className="flex flex-wrap gap-2 pt-2"
            onSubmit={(event) => {
              event.preventDefault();
              const title = linkTitle.trim() || linkId.trim();
              if (!linkId.trim() || !title) {
                setError('Enter a branch, commit or pull request name.');
                return;
              }
              setError(null);
              void apiRequest(`/tickets/${ticketKey}/github`, {
                method: 'POST',
                body: { kind: linkKind, externalId: linkId.trim(), title },
              })
                .then(() => {
                  setLinkId('');
                  setLinkTitle('');
                  return client.invalidateQueries({ queryKey: ['github', ticketKey] });
                })
                .catch((err) => setError(mutationErrorMessage(err)));
            }}
          >
            <select
              className="h-9 rounded-md border px-2 text-sm"
              value={linkKind}
              onChange={(event) => setLinkKind(event.target.value)}
              aria-label="GitHub link kind"
            >
              <option value="branch">Branch</option>
              <option value="commit">Commit</option>
              <option value="pull_request">Pull request</option>
            </select>
            <Input
              value={linkId}
              onChange={(event) => setLinkId(event.target.value)}
              placeholder="ID or name"
              className="w-36"
            />
            <Input
              value={linkTitle}
              onChange={(event) => setLinkTitle(event.target.value)}
              placeholder="Title"
            />
            <Button size="sm" type="submit">
              Link
            </Button>
          </form>
        </CardContent>
      </Card>
    </>
  );
}
