'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ChatChannelItem, ChatChannelType, ChatMessageItem } from '@hey/shared-types';
import { useEffect, useState } from 'react';
import { mutationErrorMessage, QueryState } from '@/components/states/query-state';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { apiRequest } from '@/lib/api-client';
import { useCan } from '@/lib/current-user';
import { formatDateTime } from '@/lib/datetime';
import { getSocket } from '@/features/realtime/socket';
import { usePeoplePicker, useTeams } from '@/features/people/api';
import { useProjects } from '@/features/projects/api';

export function ChatView() {
  const client = useQueryClient();
  const people = usePeoplePicker();
  const teams = useTeams();
  const projects = useProjects({ page: 1, pageSize: 50 });
  const canManage = useCan('chat.manage_channels');
  const [channelId, setChannelId] = useState<string | null>(null);
  const [body, setBody] = useState('');
  const [q, setQ] = useState('');
  const [dmUserId, setDmUserId] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editBody, setEditBody] = useState('');
  const [replyTo, setReplyTo] = useState<ChatMessageItem | null>(null);
  const [channelType, setChannelType] = useState<ChatChannelType>('GROUP');
  const [channelName, setChannelName] = useState('');
  const [projectId, setProjectId] = useState('');
  const [teamId, setTeamId] = useState('');
  const [memberId, setMemberId] = useState('');
  const [error, setError] = useState<string | null>(null);
  const channels = useQuery({
    queryKey: ['chat', 'channels'],
    queryFn: async () => (await apiRequest<ChatChannelItem[]>('/chat/channels')).data,
  });
  const messages = useQuery({
    queryKey: ['chat', 'messages', channelId],
    queryFn: async () =>
      (await apiRequest<ChatMessageItem[]>(`/chat/channels/${channelId}/messages`)).data,
    enabled: Boolean(channelId),
  });
  const search = useQuery({
    queryKey: ['chat', 'search', q],
    queryFn: async () =>
      (await apiRequest<ChatMessageItem[]>(`/chat/search?q=${encodeURIComponent(q)}`)).data,
    enabled: q.trim().length > 0,
  });
  const send = useMutation({
    mutationFn: async () =>
      apiRequest(`/chat/channels/${channelId}/messages`, {
        method: 'POST',
        body: { body, parentId: replyTo?.id },
      }),
    onSuccess: async () => {
      setBody('');
      setReplyTo(null);
      await client.invalidateQueries({ queryKey: ['chat'] });
    },
  });
  const startDm = useMutation({
    mutationFn: async () => {
      const person = people.data?.items.find((item) => item.id === dmUserId);
      return (
        await apiRequest<ChatChannelItem>('/chat/channels', {
          method: 'POST',
          body: {
            type: 'DM',
            name: person ? `DM · ${person.name}` : 'Direct message',
            memberIds: [dmUserId],
          },
        })
      ).data;
    },
    onSuccess: async (channel) => {
      setChannelId(channel.id);
      setDmUserId('');
      await client.invalidateQueries({ queryKey: ['chat', 'channels'] });
    },
  });
  const createChannel = useMutation({
    mutationFn: async () =>
      (
        await apiRequest<ChatChannelItem>('/chat/channels', {
          method: 'POST',
          body: {
            type: channelType,
            name: channelName,
            projectId: projectId || undefined,
            teamId: teamId || undefined,
            memberIds: memberId ? [memberId] : undefined,
          },
        })
      ).data,
    onSuccess: async (channel) => {
      setChannelId(channel.id);
      setChannelName('');
      await client.invalidateQueries({ queryKey: ['chat', 'channels'] });
    },
  });

  useEffect(() => {
    if (!channelId) return;
    const socket = getSocket();
    socket.emit('joinChannel', { channelId });
    const onMessage = () => {
      void client.invalidateQueries({ queryKey: ['chat', 'messages', channelId] });
    };
    socket.on('chat.message', onMessage);
    return () => {
      socket.off('chat.message', onMessage);
    };
  }, [channelId, client]);

  const visible = q.trim() ? (search.data ?? []) : (messages.data ?? []);
  const byId = new Map((messages.data ?? []).map((item) => [item.id, item]));

  return (
    <div className="grid gap-4 lg:grid-cols-[16rem_1fr]">
      <div className="space-y-2">
        {error ? <Alert>{error}</Alert> : null}
        <Input
          value={q}
          onChange={(event) => setQ(event.target.value)}
          placeholder="Search messages"
          aria-label="Search messages"
        />
        <div className="flex gap-2">
          <Select
            value={dmUserId}
            onChange={(event) => setDmUserId(event.target.value)}
            aria-label="Direct message recipient"
          >
            <option value="">New DM</option>
            {(people.data?.items ?? []).map((person) => (
              <option key={person.id} value={person.id}>
                {person.name}
              </option>
            ))}
          </Select>
          <Button
            type="button"
            size="sm"
            disabled={!dmUserId}
            onClick={() =>
              void startDm.mutateAsync().catch((err) => setError(mutationErrorMessage(err)))
            }
          >
            Open
          </Button>
        </div>
        <form
          className="space-y-2 rounded-md border p-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (!channelName.trim()) return;
            void createChannel.mutateAsync().catch((err) => setError(mutationErrorMessage(err)));
          }}
        >
          <p className="text-xs font-medium">New channel</p>
          <Select
            value={channelType}
            onChange={(event) => setChannelType(event.target.value as ChatChannelType)}
            aria-label="Channel type"
          >
            <option value="GROUP">Group</option>
            {canManage ? <option value="PROJECT_PUBLIC">Public project</option> : null}
            {canManage ? <option value="PROJECT_PRIVATE">Private project</option> : null}
            {canManage ? <option value="TEAM">Team</option> : null}
            {canManage ? <option value="ANNOUNCEMENT">Announcement</option> : null}
          </Select>
          <Input
            value={channelName}
            onChange={(event) => setChannelName(event.target.value)}
            placeholder="Channel name"
          />
          {channelType === 'PROJECT_PUBLIC' || channelType === 'PROJECT_PRIVATE' ? (
            <Select
              value={projectId}
              onChange={(event) => setProjectId(event.target.value)}
              aria-label="Project"
            >
              <option value="">Choose a project</option>
              {(projects.data?.items ?? []).map((project) => (
                <option key={project.id} value={project.id}>
                  {project.key} · {project.name}
                </option>
              ))}
            </Select>
          ) : null}
          {channelType === 'TEAM' ? (
            <Select
              value={teamId}
              onChange={(event) => setTeamId(event.target.value)}
              aria-label="Team"
            >
              <option value="">Choose a team</option>
              {(teams.data ?? []).map((team) => (
                <option key={team.id} value={team.id}>
                  {team.name}
                </option>
              ))}
            </Select>
          ) : null}
          {channelType === 'GROUP' || channelType === 'PROJECT_PRIVATE' ? (
            <Select
              value={memberId}
              onChange={(event) => setMemberId(event.target.value)}
              aria-label="Channel member"
            >
              <option value="">Add a member</option>
              {(people.data?.items ?? []).map((person) => (
                <option key={person.id} value={person.id}>
                  {person.name}
                </option>
              ))}
            </Select>
          ) : null}
          <Button type="submit" size="sm" disabled={!channelName.trim()}>
            Create
          </Button>
        </form>
        <QueryState query={channels}>
          {(items) => (
            <ul className="space-y-1">
              {items.map((channel) => (
                <li key={channel.id}>
                  <button
                    type="button"
                    className={`w-full rounded-md px-2 py-1.5 text-left text-sm ${
                      channelId === channel.id ? 'bg-secondary' : 'hover:bg-accent'
                    }`}
                    onClick={() => {
                      setChannelId(channel.id);
                      setReplyTo(null);
                    }}
                  >
                    {channel.name}
                    {channel.unreadCount > 0 ? ` · ${channel.unreadCount}` : ''}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </QueryState>
      </div>
      <div className="space-y-3">
        {channelId || q.trim() ? (
          <ul className="space-y-2">
            {visible.map((item) => (
              <li
                key={item.id}
                className={`rounded-md border p-2 text-sm ${item.parentId ? 'ml-6' : ''}`}
              >
                <p className="font-medium">
                  {item.author.name}
                  {item.pinned ? ' · pinned' : ''}
                  {item.editedAt ? ' · edited' : ''}
                </p>
                <p className="text-xs text-muted-foreground">{formatDateTime(item.createdAt)}</p>
                {item.parentId ? (
                  <p className="text-xs text-muted-foreground">
                    Reply to {byId.get(item.parentId)?.author.name ?? 'a message'}
                  </p>
                ) : null}
                {editingId === item.id ? (
                  <form
                    className="mt-2 flex gap-2"
                    onSubmit={(event) => {
                      event.preventDefault();
                      void apiRequest(`/chat/messages/${item.id}`, {
                        method: 'PATCH',
                        body: { body: editBody },
                      })
                        .then(() => {
                          setEditingId(null);
                          return client.invalidateQueries({ queryKey: ['chat'] });
                        })
                        .catch((err) => setError(mutationErrorMessage(err)));
                    }}
                  >
                    <Input value={editBody} onChange={(event) => setEditBody(event.target.value)} />
                    <Button type="submit" size="sm">
                      Save
                    </Button>
                  </form>
                ) : (
                  <p>{item.deletedAt ? 'Message deleted' : item.body}</p>
                )}
                {item.ticketKey ? (
                  <p className="text-xs text-muted-foreground">{item.ticketKey}</p>
                ) : null}
                {item.attachments.map((file) => (
                  <p key={file.id} className="text-xs text-muted-foreground">
                    {file.originalName}
                  </p>
                ))}
                {!item.deletedAt && channelId ? (
                  <div className="mt-2 flex flex-wrap gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => setReplyTo(item)}
                    >
                      Reply
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        setEditingId(item.id);
                        setEditBody(item.body);
                      }}
                    >
                      Edit
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() =>
                        void apiRequest(`/chat/channels/${channelId}/messages/${item.id}/pin`, {
                          method: 'POST',
                        })
                          .then(() => client.invalidateQueries({ queryKey: ['chat'] }))
                          .catch((err) => setError(mutationErrorMessage(err)))
                      }
                    >
                      Pin
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() =>
                        void apiRequest(`/chat/messages/${item.id}`, { method: 'DELETE' })
                          .then(() => client.invalidateQueries({ queryKey: ['chat'] }))
                          .catch((err) => setError(mutationErrorMessage(err)))
                      }
                    >
                      Delete
                    </Button>
                    <label className="text-xs underline">
                      Attach
                      <input
                        type="file"
                        className="sr-only"
                        onChange={(event) => {
                          const file = event.target.files?.[0];
                          if (!file) return;
                          const data = new FormData();
                          data.append('file', file);
                          void apiRequest(`/chat/messages/${item.id}/attachments`, {
                            method: 'POST',
                            body: data,
                          })
                            .then(() => client.invalidateQueries({ queryKey: ['chat'] }))
                            .catch((err) => setError(mutationErrorMessage(err)));
                        }}
                      />
                    </label>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">Choose a channel.</p>
        )}
        {channelId ? (
          <form
            className="space-y-2"
            onSubmit={(event) => {
              event.preventDefault();
              if (body.trim()) {
                void send.mutateAsync().catch((err) => setError(mutationErrorMessage(err)));
              }
            }}
          >
            {replyTo ? (
              <p className="text-xs text-muted-foreground">
                Replying to {replyTo.author.name}: {replyTo.body.slice(0, 80)}
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="ml-2 h-7"
                  onClick={() => setReplyTo(null)}
                >
                  Cancel
                </Button>
              </p>
            ) : null}
            <div className="flex gap-2">
              <Input
                value={body}
                onChange={(event) => setBody(event.target.value)}
                placeholder={replyTo ? 'Reply' : 'Message'}
              />
              <Button type="submit">Send</Button>
            </div>
          </form>
        ) : null}
      </div>
    </div>
  );
}
