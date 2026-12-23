'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { AutomationExecutionItem, AutomationRuleItem } from '@hey/shared-types';
import { useState } from 'react';
import { mutationErrorMessage, QueryState } from '@/components/states/query-state';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { apiRequest } from '@/lib/api-client';

export function AutomationView() {
  const client = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const rules = useQuery({
    queryKey: ['automation', 'rules'],
    queryFn: async () => (await apiRequest<AutomationRuleItem[]>('/automation/rules')).data,
  });
  const executions = useQuery({
    queryKey: ['automation', 'executions'],
    queryFn: async () =>
      (await apiRequest<AutomationExecutionItem[]>('/automation/executions')).data,
  });
  const create = useMutation({
    mutationFn: async (form: FormData) =>
      apiRequest('/automation/rules', {
        method: 'POST',
        body: {
          name: String(form.get('name') ?? ''),
          trigger: String(form.get('trigger') ?? 'ticket.transitioned'),
          conditions: [],
          actions: [
            {
              type: String(form.get('action') ?? 'notify'),
              title: 'Automation',
              body: 'A rule ran.',
            },
          ],
          enabled: true,
        },
      }),
    onSuccess: async () => client.invalidateQueries({ queryKey: ['automation'] }),
  });

  return (
    <div className="space-y-4">
      {error ? <Alert>{error}</Alert> : null}
      <Card>
        <CardHeader>
          <CardTitle>New rule</CardTitle>
        </CardHeader>
        <CardContent>
          <form
            className="flex flex-wrap gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              void create
                .mutateAsync(new FormData(event.currentTarget))
                .then(() => event.currentTarget.reset())
                .catch((err) => setError(mutationErrorMessage(err)));
            }}
          >
            <Input name="name" placeholder="Rule name" required />
            <Select name="trigger" defaultValue="ticket.transitioned">
              <option value="ticket.created">Ticket created</option>
              <option value="ticket.transitioned">Ticket transitioned</option>
              <option value="ticket.assigned">Ticket assigned</option>
              <option value="github.pr_merged">Pull request merged</option>
              <option value="ticket.due">Ticket due today</option>
            </Select>
            <Select name="action" defaultValue="notify">
              <option value="notify">Notify</option>
              <option value="comment">Comment</option>
            </Select>
            <Button type="submit">Create</Button>
          </form>
        </CardContent>
      </Card>
      <QueryState query={rules}>
        {(items) => (
          <ul className="space-y-2">
            {items.map((rule) => (
              <li key={rule.id} className="rounded-md border p-3 text-sm">
                <p className="font-medium">
                  {rule.name} · {rule.trigger} · {rule.enabled ? 'on' : 'off'}
                </p>
                <div className="mt-2 flex gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      void apiRequest(`/automation/rules/${rule.id}/test`, {
                        method: 'POST',
                        body: { dryRun: true },
                      }).then(() => client.invalidateQueries({ queryKey: ['automation'] }))
                    }
                  >
                    Dry-run
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() =>
                      void apiRequest(`/automation/rules/${rule.id}`, {
                        method: 'PATCH',
                        body: { enabled: !rule.enabled },
                      }).then(() => client.invalidateQueries({ queryKey: ['automation'] }))
                    }
                  >
                    {rule.enabled ? 'Disable' : 'Enable'}
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </QueryState>
      <Card>
        <CardHeader>
          <CardTitle>Execution log</CardTitle>
        </CardHeader>
        <CardContent>
          <QueryState query={executions}>
            {(items) => (
              <ul className="space-y-1 text-sm">
                {items.map((item) => (
                  <li key={item.id}>
                    {item.status} · {item.triggerKey}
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
