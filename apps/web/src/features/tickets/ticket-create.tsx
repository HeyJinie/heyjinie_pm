'use client';

import { createTicketSchema } from '@hey/shared-validation';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { mutationErrorMessage } from '@/components/states/query-state';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { useProject } from '@/features/projects/api';
import { useCreateTicket, useTicketTemplates } from './api';
import { formatMinutes } from '@/features/people/format';

export function TicketCreateForm({ projectKey }: { projectKey: string }) {
  const router = useRouter();
  const project = useProject(projectKey);
  const create = useCreateTicket(projectKey);
  const [error, setError] = useState<string | null>(null);
  const templates = useTicketTemplates(projectKey);
  const [templateId, setTemplateId] = useState('');
  const template = (templates.data ?? []).find((t) => t.id === templateId) ?? null;

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    setError(null);
    const parsed = createTicketSchema.safeParse({
      title: String(formData.get('title') ?? ''),
      description: String(formData.get('description') ?? ''),
      type: String(formData.get('type') ?? 'TASK'),
      priority: String(formData.get('priority') ?? 'MEDIUM'),
      assigneeId: String(formData.get('assigneeId') ?? '') || null,
      dueDate: String(formData.get('dueDate') ?? '') || null,
      acceptanceCriteria: String(formData.get('acceptanceCriteria') ?? ''),
      // Template-only fields the form does not show (P1-41).
      ...(template
        ? {
            estimateMinutes: template.estimateMinutes,
            storyPoints: template.storyPoints,
            labelIds: template.labelIds,
          }
        : {}),
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Please check the submitted fields.');
      return;
    }
    try {
      const ticket = await create.mutateAsync(parsed.data);
      router.push(`/projects/${projectKey}/issues/${ticket.key}`);
    } catch (err) {
      setError(mutationErrorMessage(err));
    }
  }

  return (
    <Card>
      <CardContent className="pt-6">
        {(templates.data ?? []).length > 0 ? (
          <div className="mb-4 flex flex-wrap items-end gap-3 border-b pb-4">
            <FormField id="template" label="Start from a template">
              {(f) => (
                <Select
                  {...f}
                  value={templateId}
                  onChange={(e) => setTemplateId(e.target.value)}
                  className="w-64"
                >
                  <option value="">Blank ticket</option>
                  {(templates.data ?? []).map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </Select>
              )}
            </FormField>
            {template ? (
              <p className="text-sm text-muted-foreground">
                {template.description ?? 'Fields below are pre-filled; change anything you need.'}
                {template.estimateMinutes != null
                  ? ` Estimate: ${formatMinutes(template.estimateMinutes)}.`
                  : ''}
                {template.labelIds.length
                  ? ` Adds ${template.labelIds.length} label${template.labelIds.length === 1 ? '' : 's'}.`
                  : ''}
              </p>
            ) : null}
          </div>
        ) : null}
        <form key={templateId} onSubmit={onSubmit} className="grid gap-4 md:grid-cols-2">
          {error ? (
            <div className="md:col-span-2">
              <Alert>{error}</Alert>
            </div>
          ) : null}
          <div className="md:col-span-2">
            <FormField id="title" label="Title">
              {(f) => (
                <Input
                  {...f}
                  name="title"
                  required
                  maxLength={300}
                  defaultValue={template?.titlePrefix ? `${template.titlePrefix} ` : ''}
                />
              )}
            </FormField>
          </div>
          <div className="md:col-span-2">
            <FormField id="description" label="Description">
              {(f) => (
                <Textarea {...f} name="description" rows={5} defaultValue={template?.body ?? ''} />
              )}
            </FormField>
          </div>
          <FormField id="type" label="Type">
            {(f) => (
              <Select {...f} name="type" defaultValue={template?.type ?? 'TASK'}>
                <option value="EPIC">Epic</option>
                <option value="STORY">Story</option>
                <option value="TASK">Task</option>
                <option value="BUG">Bug</option>
                <option value="SUBTASK">Subtask</option>
                <option value="IMPROVEMENT">Improvement</option>
                <option value="TECHNICAL_DEBT">Technical debt</option>
                <option value="RESEARCH">Research</option>
              </Select>
            )}
          </FormField>
          <FormField id="priority" label="Priority">
            {(f) => (
              <Select {...f} name="priority" defaultValue={template?.priority ?? 'MEDIUM'}>
                <option value="CRITICAL">Critical</option>
                <option value="HIGH">High</option>
                <option value="MEDIUM">Medium</option>
                <option value="LOW">Low</option>
              </Select>
            )}
          </FormField>
          <FormField id="assigneeId" label="Assignee">
            {(f) => (
              <Select
                {...f}
                name="assigneeId"
                defaultValue=""
                key={(project.data?.members ?? []).map((member) => member.id).join(',')}
              >
                <option key="unassigned" value="">
                  Unassigned
                </option>
                {(project.data?.members ?? []).map((member) => (
                  <option key={member.id} value={member.id}>
                    {member.name}
                  </option>
                ))}
              </Select>
            )}
          </FormField>
          <FormField id="dueDate" label="Due date">
            {(f) => <Input {...f} name="dueDate" type="date" />}
          </FormField>
          <div className="md:col-span-2">
            <FormField id="acceptanceCriteria" label="Acceptance criteria">
              {(f) => (
                <Textarea
                  {...f}
                  name="acceptanceCriteria"
                  rows={3}
                  defaultValue={template?.acceptanceCriteria ?? ''}
                />
              )}
            </FormField>
          </div>
          <div className="md:col-span-2">
            <Button type="submit" disabled={create.isPending}>
              {create.isPending ? 'Creating…' : 'Create ticket'}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
