'use client';

import Link from 'next/link';
import { useState } from 'react';
import { mutationErrorMessage, QueryState } from '@/components/states/query-state';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { useProject } from '@/features/projects/api';
import { formatDateTime } from '@/lib/datetime';
import {
  useAddComment,
  useAssignTicket,
  useTicket,
  useTicketActivity,
  useTicketAttachments,
  useTicketComments,
  useTicketHistory,
  useTransitionTicket,
  useUpdateTicket,
  useUploadAttachment,
} from './api';
import { TICKET_PRIORITY_LABEL, TICKET_TYPE_LABEL } from './format';
import { TicketExtras } from './ticket-extras';

export function TicketDetailView({ ticketKey }: { ticketKey: string }) {
  const ticket = useTicket(ticketKey);
  return (
    <QueryState query={ticket}>{(data) => <TicketDetailBody ticketKey={data.key} />}</QueryState>
  );
}

function TicketDetailBody({ ticketKey }: { ticketKey: string }) {
  const ticket = useTicket(ticketKey);
  const data = ticket.data!;
  const project = useProject(data.project.key);
  const comments = useTicketComments(data.key);
  const activity = useTicketActivity(data.key);
  const history = useTicketHistory(data.key);
  const attachments = useTicketAttachments(data.key);
  const update = useUpdateTicket(data.key);
  const assign = useAssignTicket(data.key);
  const transition = useTransitionTicket(data.key);
  const addComment = useAddComment(data.key);
  const upload = useUploadAttachment(data.key);
  const [error, setError] = useState<string | null>(null);
  const [comment, setComment] = useState('');
  const [replyTo, setReplyTo] = useState<string | null>(null);
  const [blockerReason, setBlockerReason] = useState(data.blockerReason ?? '');
  const canUpdate = data.permissions.includes('tickets.update');
  const canAssign = data.permissions.includes('tickets.assign');
  const canTransition = data.permissions.includes('tickets.transition');

  async function run(action: () => Promise<unknown>) {
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(mutationErrorMessage(err));
    }
  }

  return (
    <div className="space-y-4">
      <Button variant="ghost" size="sm" asChild>
        <Link href={`/projects/${data.project.key}/tickets`}>Back to tickets</Link>
      </Button>
      {error ? <Alert>{error}</Alert> : null}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="font-mono text-sm text-muted-foreground">{data.key}</p>
          <h1 className="text-2xl font-semibold tracking-tight">{data.title}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {TICKET_TYPE_LABEL[data.type]} · {TICKET_PRIORITY_LABEL[data.priority]} ·{' '}
            {data.status.name}
          </p>
        </div>
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card>
            <CardHeader>
              <CardTitle>Description</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="whitespace-pre-wrap text-sm">{data.description ?? 'No description.'}</p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Comments</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <QueryState query={comments}>
                {(items) =>
                  items.length === 0 ? (
                    <p className="text-sm text-muted-foreground">No comments yet.</p>
                  ) : (
                    <ul className="space-y-3">
                      {items.map((item) => (
                        <li key={item.id} className={item.parentId ? 'ml-6' : ''}>
                          <p className="text-sm font-medium">{item.author.name}</p>
                          <p className="whitespace-pre-wrap text-sm">{item.body}</p>
                          {canUpdate && !item.parentId ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              className="mt-1 h-7 px-2"
                              onClick={() => setReplyTo(item.id)}
                            >
                              Reply
                            </Button>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                  )
                }
              </QueryState>
              {canUpdate ? (
                <form
                  className="space-y-2"
                  onSubmit={(event) => {
                    event.preventDefault();
                    if (!comment.trim()) return;
                    void run(() =>
                      addComment.mutateAsync({ body: comment, parentId: replyTo }),
                    ).then(() => {
                      setComment('');
                      setReplyTo(null);
                    });
                  }}
                >
                  <Textarea
                    value={comment}
                    onChange={(event) => setComment(event.target.value)}
                    placeholder={
                      replyTo
                        ? 'Write a reply. Mention someone with @email or @name.'
                        : 'Write a comment. Mention someone with @email or @name.'
                    }
                    rows={3}
                  />
                  <div className="flex gap-2">
                    <Button type="submit" disabled={addComment.isPending}>
                      {replyTo ? 'Reply' : 'Comment'}
                    </Button>
                    {replyTo ? (
                      <Button type="button" variant="ghost" onClick={() => setReplyTo(null)}>
                        Cancel reply
                      </Button>
                    ) : null}
                  </div>
                </form>
              ) : null}
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Attachments</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <QueryState query={attachments}>
                {(items) =>
                  items.length === 0 ? (
                    <p className="text-sm text-muted-foreground">No attachments.</p>
                  ) : (
                    <ul className="space-y-2 text-sm">
                      {items.map((item) => (
                        <li key={item.id}>
                          <button
                            type="button"
                            className="hover:underline"
                            onClick={() =>
                              void run(async () => {
                                const res = await fetch(
                                  `/api/v1/tickets/${data.key}/attachments/${item.id}`,
                                  { credentials: 'same-origin' },
                                );
                                const body = (await res.json()) as { data?: { url: string } };
                                if (body.data?.url)
                                  window.open(body.data.url, '_blank', 'noopener');
                              })
                            }
                          >
                            {item.originalName}
                          </button>
                        </li>
                      ))}
                    </ul>
                  )
                }
              </QueryState>
              {canUpdate ? (
                <Input
                  type="file"
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (file) void run(() => upload.mutateAsync(file));
                  }}
                />
              ) : null}
            </CardContent>
          </Card>
        </div>
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Details</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <p>
                <span className="text-muted-foreground">Reporter:</span> {data.reporter.name}
              </p>
              <label className="block space-y-1">
                Assignee
                <Select
                  value={data.assignee?.id ?? ''}
                  disabled={!canAssign}
                  onChange={(event) =>
                    void run(() => assign.mutateAsync(event.target.value || null))
                  }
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
              </label>
              <p>
                <span className="text-muted-foreground">Due:</span> {data.dueDate ?? '—'}
              </p>
              {canUpdate ? (
                <label className="block space-y-1">
                  Acceptance criteria
                  <Textarea
                    defaultValue={data.acceptanceCriteria ?? ''}
                    rows={3}
                    onBlur={(event) =>
                      void run(() => update.mutateAsync({ acceptanceCriteria: event.target.value }))
                    }
                  />
                </label>
              ) : (
                <p>{data.acceptanceCriteria ?? 'No acceptance criteria.'}</p>
              )}
              {canUpdate ? (
                <label className="block space-y-1">
                  Code review link
                  <Input
                    defaultValue={data.codeReviewUrl ?? ''}
                    onBlur={(event) =>
                      void run(() => update.mutateAsync({ codeReviewUrl: event.target.value }))
                    }
                  />
                </label>
              ) : null}
            </CardContent>
          </Card>
          {canTransition ? (
            <Card>
              <CardHeader>
                <CardTitle>Move</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                <Input
                  value={blockerReason}
                  onChange={(event) => setBlockerReason(event.target.value)}
                  placeholder="Blocker reason, if needed"
                />
                {data.availableTransitions.map((item) => (
                  <Button
                    key={item.id}
                    variant="outline"
                    className="w-full"
                    onClick={() =>
                      void run(() =>
                        transition.mutateAsync({
                          toStatusId: item.toStatusId,
                          blockerReason: blockerReason || null,
                        }),
                      )
                    }
                  >
                    {item.name}
                  </Button>
                ))}
              </CardContent>
            </Card>
          ) : null}
          <TicketExtras ticketKey={data.key} ticketId={data.id} />
          <Card>
            <CardHeader>
              <CardTitle>History</CardTitle>
            </CardHeader>
            <CardContent>
              <QueryState query={history}>
                {(items) => (
                  <ul className="space-y-2 text-sm">
                    {items.map((item) => (
                      <li key={item.id}>
                        {item.fromStatus ? `${item.fromStatus.name} → ` : ''}
                        {item.toStatus.name}
                        <p className="text-xs text-muted-foreground">
                          {item.actor?.name ?? 'System'} · {formatDateTime(item.createdAt)}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </QueryState>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Activity</CardTitle>
            </CardHeader>
            <CardContent>
              <QueryState query={activity}>
                {(items) => (
                  <ul className="space-y-2 text-sm">
                    {items.map((item) => (
                      <li key={item.id}>
                        {item.summary}
                        <p className="text-xs text-muted-foreground">
                          {item.actor?.name ?? 'System'} · {formatDateTime(item.createdAt)}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </QueryState>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
