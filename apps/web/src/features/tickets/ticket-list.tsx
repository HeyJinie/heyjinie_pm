'use client';

import type { BulkEditResult, SavedTicketFilterItem } from '@hey/shared-types';
import { BULK_EDIT_MAX_TICKETS } from '@hey/shared-validation';
import { Bookmark, Share2, Trash2, X } from 'lucide-react';
import Link from 'next/link';
import { useDeferredValue, useState, type ReactNode } from 'react';
import { mutationErrorMessage, QueryState } from '@/components/states/query-state';
import { EmptyState } from '@/components/states/states';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/table';
import { PaginationBar } from '@/features/people/pagination-bar';
import { useProject } from '@/features/projects/api';
import {
  useBulkEditTickets,
  useDeleteSavedFilter,
  useLabels,
  useSavedFilters,
  useSaveFilter,
  useTickets,
  useUpdateSavedFilter,
  useWorkflow,
} from './api';
import { TICKET_PRIORITY_LABEL, TICKET_TYPE_LABEL } from './format';

type Filters = SavedTicketFilterItem['query'];

const EMPTY: Filters = {};

export function TicketList({ projectKey }: { projectKey: string }) {
  const project = useProject(projectKey);
  const workflow = useWorkflow(projectKey);
  const labels = useLabels(projectKey);
  const [filters, setFilters] = useState<Filters>(EMPTY);
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const q = useDeferredValue(filters.q ?? '');
  const tickets = useTickets(projectKey, {
    ...filters,
    q: q || undefined,
    page,
    pageSize: 50,
    sort: filters.sort ?? 'updatedAt:desc',
  });

  const permissions = project.data?.permissions ?? [];
  const canCreate = permissions.includes('tickets.create');
  const canBulkEdit = permissions.includes('tickets.update');
  const members = project.data?.members ?? [];
  const hasFilters = Object.values(filters).some(Boolean);

  const update = (patch: Partial<Filters>) => {
    setFilters((f) => {
      const next = { ...f, ...patch };
      for (const key of Object.keys(next) as (keyof Filters)[]) if (!next[key]) delete next[key];
      return next;
    });
    setPage(1);
    setSelected(new Set());
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Tickets</h2>
          <p className="text-sm text-muted-foreground">
            Search, filter and open work in this project.
          </p>
        </div>
        {canCreate ? (
          <Button asChild>
            <Link href={`/projects/${projectKey}/tickets/new`}>New ticket</Link>
          </Button>
        ) : null}
      </div>

      <Card>
        <div className="flex flex-wrap items-end gap-2 border-b p-3">
          <label className="min-w-48 flex-1">
            <span className="sr-only">Search tickets</span>
            <Input
              value={filters.q ?? ''}
              onChange={(e) => update({ q: e.target.value })}
              placeholder="Search by key or title"
            />
          </label>
          <FilterSelect
            label="Status"
            value={filters.statusId}
            onChange={(v) => update({ statusId: v })}
          >
            {(workflow.data?.statuses ?? []).map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </FilterSelect>
          <FilterSelect
            label="Type"
            value={filters.type}
            onChange={(v) => update({ type: v as Filters['type'] })}
          >
            {Object.entries(TICKET_TYPE_LABEL).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </FilterSelect>
          <FilterSelect
            label="Priority"
            value={filters.priority}
            onChange={(v) => update({ priority: v as Filters['priority'] })}
          >
            {Object.entries(TICKET_PRIORITY_LABEL).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </FilterSelect>
          <FilterSelect
            label="Assignee"
            value={filters.assigneeId}
            onChange={(v) => update({ assigneeId: v })}
          >
            {members.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </FilterSelect>
          <FilterSelect
            label="Label"
            value={filters.labelId}
            onChange={(v) => update({ labelId: v })}
          >
            {(labels.data ?? []).map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </FilterSelect>
          {hasFilters ? (
            <Button
              variant="ghost"
              size="sm"
              onClick={() =>
                update({
                  q: '',
                  statusId: '',
                  type: undefined,
                  priority: undefined,
                  assigneeId: '',
                  labelId: '',
                })
              }
            >
              <X /> Clear
            </Button>
          ) : null}
        </div>

        <SavedFilters
          projectKey={projectKey}
          current={filters}
          onApply={(query) => {
            setFilters(query);
            setPage(1);
            setSelected(new Set());
          }}
        />

        {canBulkEdit && selected.size > 0 ? (
          <BulkBar
            projectKey={projectKey}
            ticketIds={[...selected]}
            members={members}
            statuses={workflow.data?.statuses ?? []}
            labels={labels.data ?? []}
            onDone={() => setSelected(new Set())}
          />
        ) : null}

        <QueryState query={tickets}>
          {(data) =>
            data.items.length === 0 ? (
              <EmptyState
                title={hasFilters ? 'No tickets match these filters' : 'No tickets yet'}
                description={
                  hasFilters
                    ? 'Try different filters, or clear them.'
                    : 'Create the first ticket for this project.'
                }
              />
            ) : (
              <>
                <Table aria-busy={tickets.isFetching}>
                  <THead>
                    <TR>
                      {canBulkEdit ? (
                        <TH className="w-8">
                          <input
                            type="checkbox"
                            className="size-4 accent-primary"
                            aria-label="Select all tickets on this page"
                            checked={data.items.every((t) => selected.has(t.id))}
                            onChange={(e) =>
                              setSelected((current) => {
                                const next = new Set(current);
                                for (const t of data.items) {
                                  if (e.target.checked) next.add(t.id);
                                  else next.delete(t.id);
                                }
                                return next;
                              })
                            }
                          />
                        </TH>
                      ) : null}
                      <TH>Key</TH>
                      <TH>Title</TH>
                      <TH className="hidden md:table-cell">Type</TH>
                      <TH>Status</TH>
                      <TH className="hidden sm:table-cell">Priority</TH>
                      <TH className="hidden lg:table-cell">Assignee</TH>
                    </TR>
                  </THead>
                  <TBody>
                    {data.items.map((ticket) => (
                      <TR
                        key={ticket.id}
                        className={selected.has(ticket.id) ? 'bg-accent/40' : undefined}
                      >
                        {canBulkEdit ? (
                          <TD>
                            <input
                              type="checkbox"
                              className="size-4 accent-primary"
                              aria-label={`Select ${ticket.key}`}
                              checked={selected.has(ticket.id)}
                              onChange={(e) =>
                                setSelected((current) => {
                                  const next = new Set(current);
                                  if (e.target.checked) next.add(ticket.id);
                                  else next.delete(ticket.id);
                                  return next;
                                })
                              }
                            />
                          </TD>
                        ) : null}
                        <TD>
                          <Link
                            href={`/projects/${projectKey}/issues/${ticket.key}`}
                            className="font-mono text-sm hover:underline"
                          >
                            {ticket.key}
                          </Link>
                        </TD>
                        <TD>{ticket.title}</TD>
                        <TD className="hidden md:table-cell">{TICKET_TYPE_LABEL[ticket.type]}</TD>
                        <TD>{ticket.status.name}</TD>
                        <TD className="hidden sm:table-cell">
                          {TICKET_PRIORITY_LABEL[ticket.priority]}
                        </TD>
                        <TD className="hidden lg:table-cell">
                          {ticket.assignee?.name ?? 'Unassigned'}
                        </TD>
                      </TR>
                    ))}
                  </TBody>
                </Table>
                <PaginationBar
                  pagination={data.pagination}
                  onPage={(p) => {
                    setPage(p);
                    setSelected(new Set());
                  }}
                />
              </>
            )
          }
        </QueryState>
      </Card>
    </div>
  );
}

function FilterSelect({
  label,
  value,
  onChange,
  children,
}: {
  label: string;
  value: string | undefined;
  onChange: (value: string) => void;
  children: ReactNode;
}) {
  return (
    <label className="w-36">
      <span className="sr-only">{label}</span>
      <Select value={value ?? ''} onChange={(e) => onChange(e.target.value)}>
        <option value="">{`All ${label.toLowerCase()}`}</option>
        {children}
      </Select>
    </label>
  );
}

function SavedFilters({
  projectKey,
  current,
  onApply,
}: {
  projectKey: string;
  current: Filters;
  onApply: (query: Filters) => void;
}) {
  const filters = useSavedFilters(projectKey);
  const save = useSaveFilter(projectKey);
  const share = useUpdateSavedFilter(projectKey);
  const remove = useDeleteSavedFilter(projectKey);
  const [activeId, setActiveId] = useState('');
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState('');
  const [shared, setShared] = useState(false);
  const list = filters.data ?? [];
  const active = list.find((f) => f.id === activeId);
  const error = save.error ?? share.error ?? remove.error;
  const canSave = Object.values(current).some(Boolean);

  return (
    <div className="flex flex-wrap items-center gap-2 border-b bg-muted/20 px-3 py-2 text-sm">
      <Bookmark className="size-4 text-muted-foreground" aria-hidden />
      <label className="w-56">
        <span className="sr-only">Saved filters</span>
        <Select
          value={activeId}
          onChange={(e) => {
            setActiveId(e.target.value);
            const chosen = list.find((f) => f.id === e.target.value);
            if (chosen) onApply(chosen.query);
          }}
        >
          <option value="">{list.length ? 'Saved filters…' : 'No saved filters yet'}</option>
          {list.map((f) => (
            <option key={f.id} value={f.id}>
              {f.name}
              {f.mine ? '' : ` (by ${f.owner.name})`}
            </option>
          ))}
        </Select>
      </label>
      {active?.mine ? (
        <>
          <Button
            variant="ghost"
            size="sm"
            disabled={share.isPending}
            onClick={() => share.mutate({ id: active.id, isShared: !active.isShared })}
          >
            <Share2 /> {active.isShared ? 'Stop sharing' : 'Share with project'}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            aria-label={`Delete saved filter ${active.name}`}
            disabled={remove.isPending}
            onClick={() => remove.mutate(active.id, { onSuccess: () => setActiveId('') })}
          >
            <Trash2 />
          </Button>
        </>
      ) : active ? (
        <Badge variant="outline">Shared by {active.owner.name}</Badge>
      ) : null}

      <div className="ml-auto flex flex-wrap items-center gap-2">
        {naming ? (
          <form
            className="flex flex-wrap items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              save.mutate(
                { name, query: current, isShared: shared },
                {
                  onSuccess: (created) => {
                    setNaming(false);
                    setName('');
                    setShared(false);
                    setActiveId(created.id);
                  },
                },
              );
            }}
          >
            <label>
              <span className="sr-only">Filter name</span>
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Filter name"
                className="h-8 w-44"
                autoFocus
                required
                maxLength={80}
              />
            </label>
            <label className="flex items-center gap-1.5">
              <input
                type="checkbox"
                className="size-4 accent-primary"
                checked={shared}
                onChange={(e) => setShared(e.target.checked)}
              />
              Share with project
            </label>
            <Button type="submit" size="sm" disabled={!name || save.isPending}>
              Save
            </Button>
            <Button type="button" variant="ghost" size="sm" onClick={() => setNaming(false)}>
              Cancel
            </Button>
          </form>
        ) : (
          <Button
            variant="outline"
            size="sm"
            disabled={!canSave}
            title={canSave ? undefined : 'Set a filter first'}
            onClick={() => {
              save.reset();
              setNaming(true);
            }}
          >
            Save current filter
          </Button>
        )}
      </div>
      {error ? <Alert className="w-full">{mutationErrorMessage(error)}</Alert> : null}
    </div>
  );
}

function BulkBar({
  projectKey,
  ticketIds,
  members,
  statuses,
  labels,
  onDone,
}: {
  projectKey: string;
  ticketIds: string[];
  members: { id: string; name: string }[];
  statuses: { id: string; name: string }[];
  labels: { id: string; name: string }[];
  onDone: () => void;
}) {
  const bulk = useBulkEditTickets(projectKey);
  const [assigneeId, setAssigneeId] = useState('');
  const [priority, setPriority] = useState('');
  const [statusId, setStatusId] = useState('');
  const [addLabelId, setAddLabelId] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [result, setResult] = useState<BulkEditResult | null>(null);
  const tooMany = ticketIds.length > BULK_EDIT_MAX_TICKETS;

  const changes: Record<string, unknown> = {
    ...(assigneeId ? { assigneeId: assigneeId === 'none' ? null : assigneeId } : {}),
    ...(priority ? { priority } : {}),
    ...(statusId ? { statusId } : {}),
    ...(addLabelId ? { addLabelId } : {}),
    ...(dueDate ? { dueDate } : {}),
  };
  const hasChanges = Object.keys(changes).length > 0;

  return (
    <div className="space-y-2 border-b bg-primary/5 p-3">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="font-medium">{ticketIds.length} selected</span>
        <label className="w-40">
          <span className="sr-only">Set assignee</span>
          <Select value={assigneeId} onChange={(e) => setAssigneeId(e.target.value)}>
            <option value="">Assignee…</option>
            <option value="none">Unassign</option>
            {members.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </Select>
        </label>
        <label className="w-32">
          <span className="sr-only">Set priority</span>
          <Select value={priority} onChange={(e) => setPriority(e.target.value)}>
            <option value="">Priority…</option>
            {Object.entries(TICKET_PRIORITY_LABEL).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
        </label>
        <label className="w-36">
          <span className="sr-only">Move to status</span>
          <Select value={statusId} onChange={(e) => setStatusId(e.target.value)}>
            <option value="">Status…</option>
            {statuses.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>
        </label>
        <label className="w-32">
          <span className="sr-only">Add label</span>
          <Select value={addLabelId} onChange={(e) => setAddLabelId(e.target.value)}>
            <option value="">Add label…</option>
            {labels.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </Select>
        </label>
        <label>
          <span className="sr-only">Set due date</span>
          <Input
            type="date"
            value={dueDate}
            onChange={(e) => setDueDate(e.target.value)}
            className="w-40"
          />
        </label>
        <Button
          size="sm"
          disabled={!hasChanges || tooMany || bulk.isPending}
          onClick={() =>
            bulk.mutate(
              { ticketIds, changes },
              {
                onSuccess: (res) => {
                  setResult(res);
                  if (res.failed === 0) onDone();
                },
              },
            )
          }
        >
          {bulk.isPending ? 'Applying…' : `Apply to ${ticketIds.length}`}
        </Button>
        <Button variant="ghost" size="sm" onClick={onDone}>
          Cancel
        </Button>
      </div>
      {tooMany ? <Alert>Select at most {BULK_EDIT_MAX_TICKETS} tickets at a time.</Alert> : null}
      {bulk.error ? <Alert>{mutationErrorMessage(bulk.error)}</Alert> : null}
      {result ? (
        <Alert variant={result.failed ? 'error' : 'success'}>
          Updated {result.updated} of {result.updated + result.failed}.
          {result.failed ? (
            <ul className="mt-1 list-disc pl-5">
              {result.results
                .filter((r) => !r.ok)
                .map((r) => (
                  <li key={r.ticketId}>
                    {r.key ?? 'Unknown ticket'}: {'message' in r ? r.message : ''}
                  </li>
                ))}
            </ul>
          ) : null}
        </Alert>
      ) : null}
    </div>
  );
}
