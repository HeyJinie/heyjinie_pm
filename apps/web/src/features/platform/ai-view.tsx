'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { AiProposalItem, AiStatus } from '@hey/shared-types';
import { useState } from 'react';
import { mutationErrorMessage } from '@/components/states/query-state';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { apiRequest } from '@/lib/api-client';

export function AiView() {
  const client = useQueryClient();
  const [prompt, setPrompt] = useState('');
  const [kind, setKind] = useState('ticket_summary');
  const [ticketKey, setTicketKey] = useState('');
  const [projectKey, setProjectKey] = useState('HEY');
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const status = useQuery({
    queryKey: ['ai', 'status'],
    queryFn: async () => (await apiRequest<AiStatus>('/ai/status')).data,
  });
  const proposals = useQuery({
    queryKey: ['ai', 'proposals'],
    queryFn: async () => (await apiRequest<AiProposalItem[]>('/ai/proposals')).data,
  });
  const run = useMutation({
    mutationFn: async () => {
      const ticket = ticketKey
        ? (await apiRequest<{ id: string }>(`/tickets/${ticketKey}`)).data
        : null;
      const project = projectKey
        ? (await apiRequest<{ id: string }>(`/projects/${projectKey}`)).data
        : null;
      return (
        await apiRequest<{ message: { body: string } }>('/ai/drafts', {
          method: 'POST',
          body: {
            kind,
            prompt,
            ticketId: ticket?.id,
            projectId: project?.id,
          },
        })
      ).data;
    },
    onSuccess: async (data) => {
      setDraft(data.message.body);
      await client.invalidateQueries({ queryKey: ['ai'] });
    },
  });

  return (
    <div className="space-y-4">
      {error ? <Alert>{error}</Alert> : null}
      <Card>
        <CardHeader>
          <CardTitle>Assistant</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm text-muted-foreground">
            {status.data?.configured
              ? `Configured. ${status.data.usedToday} of ${status.data.dailyLimit} drafts used today.`
              : 'AI is not configured. Set AI_API_KEY on the API server. Nothing is simulated.'}
          </p>
          <div className="flex flex-wrap gap-2">
            <Input
              value={projectKey}
              onChange={(event) => setProjectKey(event.target.value)}
              placeholder="Project key"
              className="w-32"
            />
            <Input
              value={ticketKey}
              onChange={(event) => setTicketKey(event.target.value)}
              placeholder="Ticket key"
              className="w-32"
            />
          </div>
          <Select value={kind} onChange={(event) => setKind(event.target.value)}>
            <option value="ticket_description">Ticket description</option>
            <option value="subtasks">Subtasks</option>
            <option value="acceptance_criteria">Acceptance criteria</option>
            <option value="project_summary">Project summary</option>
            <option value="sprint_summary">Sprint summary</option>
            <option value="ticket_summary">Ticket summary</option>
            <option value="weekly_summary">Weekly summary</option>
            <option value="chat">Chat</option>
          </Select>
          <Textarea value={prompt} onChange={(event) => setPrompt(event.target.value)} />
          <Button
            onClick={() =>
              void run.mutateAsync().catch((err) => setError(mutationErrorMessage(err)))
            }
          >
            Draft
          </Button>
          {draft ? (
            <pre className="whitespace-pre-wrap rounded-md border p-3 text-sm">{draft}</pre>
          ) : null}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Pending confirmations</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {(proposals.data ?? [])
            .filter((item) => item.status === 'PENDING')
            .map((item) => (
              <div key={item.id} className="rounded-md border p-3 text-sm">
                <p>{item.kind}</p>
                <div className="mt-2 flex gap-2">
                  <Button
                    size="sm"
                    onClick={() =>
                      void apiRequest(`/ai/proposals/${item.id}/decide`, {
                        method: 'POST',
                        body: { accept: true },
                      }).then(() => client.invalidateQueries({ queryKey: ['ai'] }))
                    }
                  >
                    Accept
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      void apiRequest(`/ai/proposals/${item.id}/decide`, {
                        method: 'POST',
                        body: { accept: false },
                      }).then(() => client.invalidateQueries({ queryKey: ['ai'] }))
                    }
                  >
                    Reject
                  </Button>
                </div>
              </div>
            ))}
        </CardContent>
      </Card>
    </div>
  );
}
