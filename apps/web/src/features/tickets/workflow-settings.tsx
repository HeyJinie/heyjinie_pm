'use client';

import { useState } from 'react';
import { mutationErrorMessage, QueryState } from '@/components/states/query-state';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { useProject } from '@/features/projects/api';
import {
  useAddWorkflowStatus,
  useAddWorkflowTransition,
  useUpdateWorkflowStatus,
  useWorkflow,
} from './api';

export function WorkflowSettings({ projectKey }: { projectKey: string }) {
  const project = useProject(projectKey);
  const workflow = useWorkflow(projectKey);
  const addStatus = useAddWorkflowStatus(projectKey);
  const addTransition = useAddWorkflowTransition(projectKey);
  const updateStatus = useUpdateWorkflowStatus(projectKey);
  const [error, setError] = useState<string | null>(null);
  const canEdit = project.data?.permissions.includes('tickets.manage_fields');

  return (
    <div className="space-y-4">
      {error ? <Alert>{error}</Alert> : null}
      <QueryState query={workflow}>
        {(data) => (
          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Statuses</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <ol className="space-y-2 text-sm">
                  {data.statuses.map((status) => (
                    <li key={status.id} className="flex items-center justify-between gap-2">
                      <span>
                        {status.name}
                        {status.isInitial ? ' · initial' : ''}
                      </span>
                      <span className="flex items-center gap-2 text-muted-foreground">
                        {status.category}
                        {canEdit ? (
                          <Input
                            className="h-8 w-16"
                            defaultValue={status.wipLimit ?? ''}
                            placeholder="WIP"
                            aria-label={`${status.name} WIP limit`}
                            onBlur={(event) => {
                              const value = event.target.value.trim();
                              void updateStatus.mutateAsync({
                                statusId: status.id,
                                wipLimit: value ? Number(value) : null,
                              });
                            }}
                          />
                        ) : status.wipLimit ? (
                          `WIP ${status.wipLimit}`
                        ) : null}
                      </span>
                    </li>
                  ))}
                </ol>
                {canEdit ? (
                  <form
                    className="grid gap-2"
                    onSubmit={(event) => {
                      event.preventDefault();
                      const form = new FormData(event.currentTarget);
                      setError(null);
                      void addStatus
                        .mutateAsync({
                          key: String(form.get('key') ?? ''),
                          name: String(form.get('name') ?? ''),
                          category: String(form.get('category') ?? 'TODO'),
                        })
                        .then(() => event.currentTarget.reset())
                        .catch((err) => setError(mutationErrorMessage(err)));
                    }}
                  >
                    <Input name="name" placeholder="Status name" required />
                    <Input name="key" placeholder="status_key" required />
                    <Select name="category" defaultValue="TODO">
                      <option value="TODO">To do</option>
                      <option value="IN_PROGRESS">In progress</option>
                      <option value="DONE">Done</option>
                    </Select>
                    <Button type="submit">Add status</Button>
                  </form>
                ) : null}
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>Transitions</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <ul className="space-y-2 text-sm">
                  {data.transitions.map((transition) => {
                    const from = data.statuses.find(
                      (status) => status.id === transition.fromStatusId,
                    );
                    const to = data.statuses.find((status) => status.id === transition.toStatusId);
                    return (
                      <li key={transition.id}>
                        {transition.name}: {from?.name} → {to?.name}
                      </li>
                    );
                  })}
                </ul>
                {canEdit ? (
                  <form
                    className="grid gap-2"
                    onSubmit={(event) => {
                      event.preventDefault();
                      const form = new FormData(event.currentTarget);
                      setError(null);
                      void addTransition
                        .mutateAsync({
                          name: String(form.get('name') ?? ''),
                          fromStatusId: String(form.get('fromStatusId') ?? ''),
                          toStatusId: String(form.get('toStatusId') ?? ''),
                        })
                        .catch((err) => setError(mutationErrorMessage(err)));
                    }}
                  >
                    <Input name="name" placeholder="Transition name" required />
                    <Select name="fromStatusId" required>
                      {data.statuses.map((status) => (
                        <option key={status.id} value={status.id}>
                          From {status.name}
                        </option>
                      ))}
                    </Select>
                    <Select name="toStatusId" required>
                      {data.statuses.map((status) => (
                        <option key={status.id} value={status.id}>
                          To {status.name}
                        </option>
                      ))}
                    </Select>
                    <Button type="submit">Add transition</Button>
                  </form>
                ) : null}
              </CardContent>
            </Card>
          </div>
        )}
      </QueryState>
    </div>
  );
}
