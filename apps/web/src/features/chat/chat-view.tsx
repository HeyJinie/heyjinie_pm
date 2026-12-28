'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  ChatChannelItem,
  ChatChannelType,
  ChatContactItem,
  ChatMessageItem,
} from '@hey/shared-types';
import { Search, Users } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { mutationErrorMessage, QueryState } from '@/components/states/query-state';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { UserAvatar } from '@/features/people/user-avatar';
import { usePeoplePicker, useTeams } from '@/features/people/api';
import { useProjects } from '@/features/projects/api';
import { getSocket } from '@/features/realtime/socket';
import { apiRequest } from '@/lib/api-client';
import { useCan, useCurrentUser } from '@/lib/current-user';
import { formatDateTime, formatTime } from '@/lib/datetime';
import { cn } from '@/lib/utils';

type SidebarTab = 'chats' | 'channels';

export function ChatView({ initialChannelId }: { initialChannelId?: string }) {
  const me = useCurrentUser();
  const client = useQueryClient();
  const people = usePeoplePicker();
  const teams = useTeams();
  const projects = useProjects({ page: 1, pageSize: 50 });
  const canManage = useCan('chat.manage_channels');
  const [tab, setTab] = useState<SidebarTab>('chats');
  const [channelId, setChannelId] = useState<string | null>(initialChannelId ?? null);
  const [activeContactId, setActiveContactId] = useState<string | null>(null);
  const [body, setBody] = useState('');
  const [q, setQ] = useState('');
  const [peopleQuery, setPeopleQuery] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editBody, setEditBody] = useState('');
  const [replyTo, setReplyTo] = useState<ChatMessageItem | null>(null);
  const [channelType, setChannelType] = useState<ChatChannelType>('GROUP');
  const [channelName, setChannelName] = useState('');
  const [projectId, setProjectId] = useState('');
  const [teamId, setTeamId] = useState('');
  const [memberId, setMemberId] = useState('');
  const [groupOpen, setGroupOpen] = useState(false);
  const [groupName, setGroupName] = useState('');
  const [groupMemberIds, setGroupMemberIds] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);

  const contacts = useQuery({
    queryKey: ['chat', 'contacts'],
    queryFn: async () => (await apiRequest<ChatContactItem[]>('/chat/contacts')).data,
    refetchInterval: 15_000,
  });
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
  const openDm = useMutation({
    mutationFn: async (userId: string) =>
      (await apiRequest<ChatChannelItem>('/chat/dm', { method: 'POST', body: { userId } })).data,
    onSuccess: async (channel, userId) => {
      setActiveContactId(userId);
      setChannelId(channel.id);
      setReplyTo(null);
      setTab('chats');
      await client.invalidateQueries({ queryKey: ['chat'] });
    },
  });
  const createChannel = useMutation({
    mutationFn: async (input?: { type: ChatChannelType; name: string; memberIds?: string[] }) =>
      (
        await apiRequest<ChatChannelItem>('/chat/channels', {
          method: 'POST',
          body: input ?? {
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
      setActiveContactId(null);
      setChannelName('');
      setGroupName('');
      setGroupMemberIds([]);
      setGroupOpen(false);
      setTab(channel.type === 'GROUP' ? 'chats' : 'channels');
      await client.invalidateQueries({ queryKey: ['chat', 'channels'] });
    },
  });

  useEffect(() => {
    if (!channelId) return;
    const socket = getSocket();
    socket.emit('joinChannel', { channelId });
    const onMessage = () => {
      void client.invalidateQueries({ queryKey: ['chat', 'messages', channelId] });
      void client.invalidateQueries({ queryKey: ['chat', 'contacts'] });
    };
    socket.on('chat.message', onMessage);
    return () => {
      socket.off('chat.message', onMessage);
    };
  }, [channelId, client]);

  const visibleContacts = useMemo(() => {
    const needle = peopleQuery.trim().toLowerCase();
    return (contacts.data ?? []).filter((person) => {
      if (!needle) return true;
      return (
        person.name.toLowerCase().includes(needle) ||
        person.email.toLowerCase().includes(needle) ||
        (person.designation ?? '').toLowerCase().includes(needle)
      );
    });
  }, [contacts.data, peopleQuery]);
  const visibleGroups = useMemo(() => {
    const needle = peopleQuery.trim().toLowerCase();
    return (channels.data ?? []).filter((channel) => {
      if (channel.type !== 'GROUP') return false;
      if (!needle) return true;
      return channel.name.toLowerCase().includes(needle);
    });
  }, [channels.data, peopleQuery]);

  const activeChannel = channels.data?.find((channel) => channel.id === channelId) ?? null;
  const activeContact =
    contacts.data?.find(
      (person) => person.id === (activeContactId ?? activeChannel?.peer?.id ?? null),
    ) ?? null;
  const visibleMessages = q.trim() ? (search.data ?? []) : (messages.data ?? []);
  const byId = new Map((messages.data ?? []).map((item) => [item.id, item]));
  const headerName = activeContact?.name ?? activeChannel?.name ?? 'Chat';
  const headerStatus = activeContact
    ? activeContact.online
      ? 'Online'
      : activeContact.lastSeenAt
        ? `Last seen ${formatDateTime(activeContact.lastSeenAt)}`
        : 'Offline'
    : (activeChannel?.type.replaceAll('_', ' ').toLowerCase() ?? '');

  return (
    <div className="-mx-4 -my-6 flex h-[calc(100dvh-3.5rem)] overflow-hidden border-t bg-card lg:-mx-8">
      <aside className="flex w-full max-w-sm shrink-0 flex-col border-r md:w-80">
        <div className="space-y-3 border-b p-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h1 className="text-lg font-semibold">Chats</h1>
              <p className="text-xs text-muted-foreground">
                Click an employee to start a conversation.
              </p>
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                setTab('chats');
                setGroupOpen((value) => !value);
              }}
            >
              <Users />
              New group
            </Button>
          </div>
          <div className="flex rounded-md border p-0.5">
            <button
              type="button"
              className={cn(
                'flex-1 rounded px-2 py-1 text-sm',
                tab === 'chats' ? 'bg-secondary font-medium' : 'text-muted-foreground',
              )}
              onClick={() => setTab('chats')}
            >
              Employees
            </button>
            <button
              type="button"
              className={cn(
                'flex-1 rounded px-2 py-1 text-sm',
                tab === 'channels' ? 'bg-secondary font-medium' : 'text-muted-foreground',
              )}
              onClick={() => setTab('channels')}
            >
              Channels
            </button>
          </div>
          {tab === 'chats' ? (
            <label className="relative block">
              <span className="sr-only">Search employees</span>
              <Search
                className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden
              />
              <Input
                className="pl-8"
                value={peopleQuery}
                onChange={(event) => setPeopleQuery(event.target.value)}
                placeholder="Search employees"
              />
            </label>
          ) : (
            <Input
              value={q}
              onChange={(event) => setQ(event.target.value)}
              placeholder="Search messages"
              aria-label="Search messages"
            />
          )}
        </div>

        {error ? (
          <div className="p-3">
            <Alert>{error}</Alert>
          </div>
        ) : null}

        <div className="min-h-0 flex-1 overflow-y-auto">
          {tab === 'chats' ? (
            <div>
              {groupOpen ? (
                <form
                  className="space-y-2 border-b p-3"
                  onSubmit={(event) => {
                    event.preventDefault();
                    if (!groupName.trim() || groupMemberIds.length === 0) return;
                    void createChannel
                      .mutateAsync({
                        type: 'GROUP',
                        name: groupName.trim(),
                        memberIds: groupMemberIds,
                      })
                      .catch((err) => setError(mutationErrorMessage(err)));
                  }}
                >
                  <p className="text-xs font-medium">New group</p>
                  <Input
                    value={groupName}
                    onChange={(event) => setGroupName(event.target.value)}
                    placeholder="Group name"
                    aria-label="Group name"
                  />
                  <ul className="max-h-40 space-y-1 overflow-y-auto rounded-md border p-2">
                    {(contacts.data ?? []).map((person) => {
                      const checked = groupMemberIds.includes(person.id);
                      return (
                        <li key={person.id}>
                          <label className="flex cursor-pointer items-center gap-2 text-sm">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                setGroupMemberIds((current) =>
                                  checked
                                    ? current.filter((id) => id !== person.id)
                                    : [...current, person.id],
                                )
                              }
                            />
                            {person.name}
                          </label>
                        </li>
                      );
                    })}
                  </ul>
                  <div className="flex gap-2">
                    <Button
                      type="submit"
                      size="sm"
                      disabled={!groupName.trim() || groupMemberIds.length === 0}
                    >
                      Create group
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        setGroupOpen(false);
                        setGroupName('');
                        setGroupMemberIds([]);
                      }}
                    >
                      Cancel
                    </Button>
                  </div>
                </form>
              ) : null}
              {visibleGroups.length > 0 ? (
                <div className="border-b">
                  <p className="px-3 pt-3 text-xs font-medium text-muted-foreground">Groups</p>
                  <ul>
                    {visibleGroups.map((group) => (
                      <li key={group.id}>
                        <button
                          type="button"
                          className={cn(
                            'flex w-full items-center gap-3 px-3 py-2.5 text-left hover:bg-accent',
                            channelId === group.id && !activeContactId && 'bg-secondary',
                          )}
                          onClick={() => {
                            setChannelId(group.id);
                            setActiveContactId(null);
                            setReplyTo(null);
                          }}
                        >
                          <span className="flex size-8 items-center justify-center rounded-full bg-secondary text-xs font-medium">
                            <Users className="size-4" />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="flex items-center justify-between gap-2">
                              <span className="truncate text-sm font-medium">{group.name}</span>
                              {group.unreadCount > 0 ? (
                                <span className="rounded-full bg-primary px-1.5 text-[10px] font-semibold text-primary-foreground">
                                  {group.unreadCount}
                                </span>
                              ) : null}
                            </span>
                            <span className="block truncate text-xs text-muted-foreground">
                              Group
                            </span>
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
              <QueryState query={contacts}>
                {(items) =>
                  visibleContacts.length === 0 ? (
                    <p className="p-4 text-sm text-muted-foreground">
                      {items.length === 0
                        ? 'No other employees yet.'
                        : 'No employees match that search.'}
                    </p>
                  ) : (
                    <ul>
                      {visibleContacts.map((person) => (
                        <li key={person.id}>
                          <button
                            type="button"
                            className={cn(
                              'flex w-full items-center gap-3 px-3 py-2.5 text-left hover:bg-accent',
                              activeContactId === person.id && 'bg-secondary',
                            )}
                            onClick={() =>
                              void openDm
                                .mutateAsync(person.id)
                                .catch((err) => setError(mutationErrorMessage(err)))
                            }
                          >
                            <span className="relative">
                              <UserAvatar name={person.name} src={person.avatarUrl} />
                              <span
                                className={cn(
                                  'absolute bottom-0 right-0 size-2.5 rounded-full border-2 border-card',
                                  person.online ? 'bg-success' : 'bg-muted-foreground/50',
                                )}
                                title={person.online ? 'Online' : 'Offline'}
                              />
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="flex items-center justify-between gap-2">
                                <span className="truncate text-sm font-medium">{person.name}</span>
                                {person.unreadCount > 0 ? (
                                  <span className="rounded-full bg-primary px-1.5 text-[10px] font-semibold text-primary-foreground">
                                    {person.unreadCount}
                                  </span>
                                ) : null}
                              </span>
                              <span className="block truncate text-xs text-muted-foreground">
                                {person.online ? 'Online' : 'Offline'}
                                {person.designation ? ` · ${person.designation}` : ''}
                              </span>
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )
                }
              </QueryState>
            </div>
          ) : (
            <div className="space-y-3 p-3">
              <form
                className="space-y-2 rounded-md border p-2"
                onSubmit={(event) => {
                  event.preventDefault();
                  if (!channelName.trim()) return;
                  void createChannel
                    .mutateAsync(
                      channelType === 'GROUP'
                        ? { type: 'GROUP', name: channelName, memberIds: groupMemberIds }
                        : undefined,
                    )
                    .catch((err) => setError(mutationErrorMessage(err)));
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
                  <ul className="max-h-32 space-y-1 overflow-y-auto rounded-md border p-2">
                    {(people.data?.items ?? [])
                      .filter((person) => person.id !== me.id)
                      .map((person) => {
                        const checked =
                          channelType === 'GROUP'
                            ? groupMemberIds.includes(person.id)
                            : memberId === person.id;
                        return (
                          <li key={person.id}>
                            <label className="flex cursor-pointer items-center gap-2 text-sm">
                              <input
                                type={channelType === 'GROUP' ? 'checkbox' : 'radio'}
                                name="channel-member"
                                checked={checked}
                                onChange={() => {
                                  if (channelType === 'GROUP') {
                                    setGroupMemberIds((current) =>
                                      checked
                                        ? current.filter((id) => id !== person.id)
                                        : [...current, person.id],
                                    );
                                  } else {
                                    setMemberId(person.id);
                                  }
                                }}
                              />
                              {person.name}
                            </label>
                          </li>
                        );
                      })}
                  </ul>
                ) : null}
                <Button
                  type="submit"
                  size="sm"
                  disabled={
                    !channelName.trim() || (channelType === 'GROUP' && groupMemberIds.length === 0)
                  }
                >
                  Create
                </Button>
              </form>
              <QueryState query={channels}>
                {(items) => (
                  <ul className="space-y-1">
                    {items
                      .filter((channel) => channel.type !== 'DM')
                      .map((channel) => (
                        <li key={channel.id}>
                          <button
                            type="button"
                            className={cn(
                              'w-full rounded-md px-2 py-1.5 text-left text-sm',
                              channelId === channel.id ? 'bg-secondary' : 'hover:bg-accent',
                            )}
                            onClick={() => {
                              setChannelId(channel.id);
                              setActiveContactId(null);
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
          )}
        </div>
      </aside>

      <section className="flex min-w-0 flex-1 flex-col bg-background">
        {channelId || q.trim() ? (
          <>
            <header className="flex items-center gap-3 border-b px-4 py-3">
              {activeContact ? (
                <span className="relative">
                  <UserAvatar name={activeContact.name} src={activeContact.avatarUrl} />
                  <span
                    className={cn(
                      'absolute bottom-0 right-0 size-2.5 rounded-full border-2 border-background',
                      activeContact.online ? 'bg-success' : 'bg-muted-foreground/50',
                    )}
                  />
                </span>
              ) : null}
              <div className="min-w-0">
                <p className="truncate font-medium">{headerName}</p>
                <p className="truncate text-xs text-muted-foreground">{headerStatus}</p>
              </div>
            </header>
            <ul className="min-h-0 flex-1 space-y-2 overflow-y-auto px-4 py-3">
              {visibleMessages.map((item) => {
                const mine = item.author.id === me.id;
                return (
                  <li
                    key={item.id}
                    className={cn(
                      'flex',
                      mine ? 'justify-end' : 'justify-start',
                      item.parentId && 'pl-6',
                    )}
                  >
                    <div
                      className={cn(
                        'max-w-[75%] rounded-2xl px-3 py-2 text-sm shadow-xs',
                        mine ? 'bg-primary text-primary-foreground' : 'bg-card border',
                      )}
                    >
                      {!mine ? <p className="text-xs font-medium">{item.author.name}</p> : null}
                      {item.parentId ? (
                        <p
                          className={cn(
                            'text-xs',
                            mine ? 'text-primary-foreground/80' : 'text-muted-foreground',
                          )}
                        >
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
                          <Input
                            value={editBody}
                            onChange={(event) => setEditBody(event.target.value)}
                          />
                          <Button type="submit" size="sm" variant="secondary">
                            Save
                          </Button>
                        </form>
                      ) : (
                        <p>{item.deletedAt ? 'Message deleted' : item.body}</p>
                      )}
                      <p
                        className={cn(
                          'mt-1 text-[10px]',
                          mine ? 'text-primary-foreground/70' : 'text-muted-foreground',
                        )}
                      >
                        {formatTime(item.createdAt)}
                        {item.editedAt ? ' · edited' : ''}
                        {item.pinned ? ' · pinned' : ''}
                      </p>
                      {item.ticketKey ? (
                        <p className="text-xs opacity-80">{item.ticketKey}</p>
                      ) : null}
                      {item.attachments.map((file) => (
                        <p key={file.id} className="text-xs opacity-80">
                          {file.originalName}
                        </p>
                      ))}
                      {!item.deletedAt && channelId ? (
                        <div className="mt-1 flex flex-wrap gap-1">
                          <button
                            type="button"
                            className="text-[10px] underline"
                            onClick={() => setReplyTo(item)}
                          >
                            Reply
                          </button>
                          {mine ? (
                            <>
                              <button
                                type="button"
                                className="text-[10px] underline"
                                onClick={() => {
                                  setEditingId(item.id);
                                  setEditBody(item.body);
                                }}
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                className="text-[10px] underline"
                                onClick={() =>
                                  void apiRequest(`/chat/messages/${item.id}`, { method: 'DELETE' })
                                    .then(() => client.invalidateQueries({ queryKey: ['chat'] }))
                                    .catch((err) => setError(mutationErrorMessage(err)))
                                }
                              >
                                Delete
                              </button>
                            </>
                          ) : null}
                          <button
                            type="button"
                            className="text-[10px] underline"
                            onClick={() =>
                              void apiRequest(
                                `/chat/channels/${channelId}/messages/${item.id}/pin`,
                                {
                                  method: 'POST',
                                },
                              )
                                .then(() => client.invalidateQueries({ queryKey: ['chat'] }))
                                .catch((err) => setError(mutationErrorMessage(err)))
                            }
                          >
                            Pin
                          </button>
                        </div>
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          </>
        ) : (
          <div className="flex flex-1 items-center justify-center p-6 text-center">
            <div>
              <p className="font-medium">Select an employee to start chatting</p>
              <p className="mt-1 text-sm text-muted-foreground">
                Online and offline status is shown next to each name.
              </p>
            </div>
          </div>
        )}
        {channelId ? (
          <form
            className="space-y-2 border-t p-3"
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
                placeholder={replyTo ? 'Reply' : 'Type a message'}
              />
              <Button type="submit">Send</Button>
            </div>
          </form>
        ) : null}
      </section>
    </div>
  );
}
