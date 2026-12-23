'use client';

import type { TicketTemplateItem } from '@hey/shared-types';
import { FileText, Pencil, Plus, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { mutationErrorMessage, QueryState } from '@/components/states/query-state';
import { EmptyState } from '@/components/states/states';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { useProject } from '@/features/projects/api';
import { formatMinutes } from '@/features/people/format';
import {
  useDeleteTicketTemplate,
  useLabels,
  useSaveTicketTemplate,
  useTicketTemplates,
} from './api';
import { TICKET_PRIORITY_LABEL, TICKET_TYPE_LABEL } from './format';

/** Project tab: ticket templates (P1-41). Managing needs tickets.manage_fields. */
export function TemplateSettings({ projectKey }: { projectKey: string }) {
  const project = useProject(projectKey);
  const templates = useTicketTemplates(projectKey);
  const remove = useDeleteTicketTemplate(projectKey);
  const [editing, setEditing] = useState<TicketTemplateItem | 'new' | null>(null);
  const canManage = project.data?.permissions.includes('tickets.manage_fields') ?? false;

  return (
    <Card>
      <CardHeader className="flex-row flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <CardTitle>Ticket templates</CardTitle>
          <CardDescription>
            Presets for common tickets, such as a bug report. People pick one on the New ticket page
            and can still change every field.
          </CardDescription>
        </div>
        {canManage ? (
          <Button onClick={() => setEditing('new')}>
            <Plus /> New template
          </Button>
        ) : null}
      </CardHeader>
      <CardContent>
        {remove.error ? <Alert className="mb-3">{mutationErrorMessage(remove.error)}</Alert> : null}
        <QueryState query={templates}>
          {(list) =>
            list.length === 0 ? (
              <EmptyState
                icon={FileText}
                title="No templates yet"
                description={
                  canManage
                    ? 'Create one for the tickets your team writes most often.'
                    : 'Project managers can add templates here.'
                }
                className="py-8"
              />
            ) : (
              <ul className="divide-y">
                {list.map((t) => (
                  <li key={t.id} className="flex flex-wrap items-center gap-3 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="font-medium">
                        {t.name} {!t.isActive ? <Badge variant="outline">Inactive</Badge> : null}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {TICKET_TYPE_LABEL[t.type]} · {TICKET_PRIORITY_LABEL[t.priority]}
                        {t.estimateMinutes != null ? ` · ${formatMinutes(t.estimateMinutes)}` : ''}
                        {t.description ? ` · ${t.description}` : ''}
                      </p>
                    </div>
                    {canManage ? (
                      <div className="flex gap-1">
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={`Edit ${t.name}`}
                          onClick={() => setEditing(t)}
                        >
                          <Pencil />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={`Delete ${t.name}`}
                          disabled={remove.isPending}
                          onClick={() => {
                            if (
                              window.confirm(
                                `Delete the "${t.name}" template? Tickets created from it are kept.`,
                              )
                            ) {
                              remove.mutate(t.id);
                            }
                          }}
                        >
                          <Trash2 />
                        </Button>
                      </div>
                    ) : null}
                  </li>
                ))}
              </ul>
            )
          }
        </QueryState>
      </CardContent>
      {editing ? (
        <TemplateDialog
          projectKey={projectKey}
          template={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
        />
      ) : null}
    </Card>
  );
}

function TemplateDialog({
  projectKey,
  template,
  onClose,
}: {
  projectKey: string;
  template: TicketTemplateItem | null;
  onClose: () => void;
}) {
  const save = useSaveTicketTemplate(projectKey);
  const labels = useLabels(projectKey);
  const [form, setForm] = useState({
    name: template?.name ?? '',
    description: template?.description ?? '',
    type: template?.type ?? 'TASK',
    priority: template?.priority ?? 'MEDIUM',
    titlePrefix: template?.titlePrefix ?? '',
    body: template?.body ?? '',
    acceptanceCriteria: template?.acceptanceCriteria ?? '',
    estimateHours: template?.estimateMinutes != null ? String(template.estimateMinutes / 60) : '',
    storyPoints: template?.storyPoints != null ? String(template.storyPoints) : '',
    labelIds: template?.labelIds ?? [],
    isActive: template?.isActive ?? true,
  });
  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) =>
    setForm((f) => ({ ...f, [key]: value }));

  const estimateMinutes =
    form.estimateHours.trim() === '' ? null : Math.round(Number(form.estimateHours) * 60);
  const storyPoints = form.storyPoints.trim() === '' ? null : Number(form.storyPoints);
  const invalidNumber =
    (estimateMinutes !== null && (!Number.isFinite(estimateMinutes) || estimateMinutes < 0)) ||
    (storyPoints !== null && (!Number.isFinite(storyPoints) || storyPoints < 0));

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (invalidNumber) return;
    save.mutate(
      {
        id: template?.id,
        name: form.name,
        description: form.description,
        type: form.type,
        priority: form.priority,
        titlePrefix: form.titlePrefix,
        body: form.body,
        acceptanceCriteria: form.acceptanceCriteria,
        estimateMinutes,
        storyPoints,
        labelIds: form.labelIds,
        isActive: form.isActive,
      },
      { onSuccess: onClose },
    );
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>{template ? `Edit ${template.name}` : 'New ticket template'}</DialogTitle>
        </DialogHeader>
        <form className="grid gap-4 sm:grid-cols-2" onSubmit={onSubmit}>
          {save.error ? (
            <div className="sm:col-span-2">
              <Alert>{mutationErrorMessage(save.error)}</Alert>
            </div>
          ) : null}
          <FormField id="tpl-name" label="Template name">
            {(f) => (
              <Input
                {...f}
                value={form.name}
                onChange={(e) => set('name', e.target.value)}
                autoFocus
                required
                maxLength={80}
              />
            )}
          </FormField>
          <FormField id="tpl-prefix" label="Title prefix" hint='Added to new titles, e.g. "[Bug]"'>
            {(f) => (
              <Input
                {...f}
                value={form.titlePrefix}
                onChange={(e) => set('titlePrefix', e.target.value)}
                maxLength={80}
              />
            )}
          </FormField>
          <div className="sm:col-span-2">
            <FormField
              id="tpl-description"
              label="What it is for"
              hint="Shown in the template picker"
            >
              {(f) => (
                <Input
                  {...f}
                  value={form.description}
                  onChange={(e) => set('description', e.target.value)}
                  maxLength={300}
                />
              )}
            </FormField>
          </div>
          <FormField id="tpl-type" label="Type">
            {(f) => (
              <Select
                {...f}
                value={form.type}
                onChange={(e) => set('type', e.target.value as typeof form.type)}
              >
                {Object.entries(TICKET_TYPE_LABEL).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </Select>
            )}
          </FormField>
          <FormField id="tpl-priority" label="Priority">
            {(f) => (
              <Select
                {...f}
                value={form.priority}
                onChange={(e) => set('priority', e.target.value as typeof form.priority)}
              >
                {Object.entries(TICKET_PRIORITY_LABEL).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </Select>
            )}
          </FormField>
          <FormField
            id="tpl-estimate"
            label="Estimate (hours)"
            error={invalidNumber ? 'Use numbers 0 or above' : undefined}
          >
            {(f) => (
              <Input
                {...f}
                inputMode="decimal"
                value={form.estimateHours}
                onChange={(e) => set('estimateHours', e.target.value)}
              />
            )}
          </FormField>
          <FormField id="tpl-points" label="Story points">
            {(f) => (
              <Input
                {...f}
                inputMode="decimal"
                value={form.storyPoints}
                onChange={(e) => set('storyPoints', e.target.value)}
              />
            )}
          </FormField>
          <div className="sm:col-span-2">
            <FormField id="tpl-body" label="Description template">
              {(f) => (
                <Textarea
                  {...f}
                  rows={6}
                  value={form.body}
                  onChange={(e) => set('body', e.target.value)}
                  placeholder={'## Steps to reproduce\n\n## Expected\n\n## Actual'}
                />
              )}
            </FormField>
          </div>
          <div className="sm:col-span-2">
            <FormField id="tpl-ac" label="Acceptance criteria">
              {(f) => (
                <Textarea
                  {...f}
                  rows={3}
                  value={form.acceptanceCriteria}
                  onChange={(e) => set('acceptanceCriteria', e.target.value)}
                />
              )}
            </FormField>
          </div>
          {(labels.data ?? []).length > 0 ? (
            <fieldset className="space-y-1.5 sm:col-span-2">
              <legend className="text-sm font-medium">Labels</legend>
              <div className="flex flex-wrap gap-3">
                {(labels.data ?? []).map((l) => (
                  <label key={l.id} className="flex items-center gap-1.5 text-sm">
                    <input
                      type="checkbox"
                      className="size-4 accent-primary"
                      checked={form.labelIds.includes(l.id)}
                      onChange={(e) =>
                        set(
                          'labelIds',
                          e.target.checked
                            ? [...form.labelIds, l.id]
                            : form.labelIds.filter((id) => id !== l.id),
                        )
                      }
                    />
                    {l.name}
                  </label>
                ))}
              </div>
            </fieldset>
          ) : null}
          <label className="flex items-center gap-2 text-sm sm:col-span-2">
            <input
              type="checkbox"
              className="size-4 accent-primary"
              checked={form.isActive}
              onChange={(e) => set('isActive', e.target.checked)}
            />
            Active (shown on the New ticket page)
          </label>
          <DialogFooter className="sm:col-span-2">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={!form.name || invalidNumber || save.isPending}>
              {save.isPending ? 'Saving…' : 'Save template'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
