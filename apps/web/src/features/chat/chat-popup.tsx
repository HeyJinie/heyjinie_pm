'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ChatMessageItem, NotificationItem } from '@hey/shared-types';
import { MessageCircle, X } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { UserAvatar } from '@/features/people/user-avatar';
import { getSocket } from '@/features/realtime/socket';
import { apiRequest } from '@/lib/api-client';
import { useCurrentUser } from '@/lib/current-user';
import { formatTime } from '@/lib/datetime';
import { cn } from '@/lib/utils';
import { chatChannelIdFromHref, shouldOpenChatPopup } from './chat-popup-model';

type ChatPopupItem = {
  channelId: string;
  title: string;
  preview: string;
};

/** Mini chat rooms that appear on the current screen when a message arrives. */
export function ChatPopupHost() {
  const pathname = usePathname();
  const [popups, setPopups] = useState<ChatPopupItem[]>([]);

  useEffect(() => {
    const socket = getSocket();
    const onNote = (item: NotificationItem) => {
      const search = typeof window === 'undefined' ? '' : window.location.search;
      if (
        !shouldOpenChatPopup({
          eventType: item.eventType,
          href: item.href,
          pathname,
          search,
        })
      ) {
        return;
      }
      const channelId = chatChannelIdFromHref(item.href);
      if (!channelId) return;
      setPopups((current) => {
        const next = current.filter((popup) => popup.channelId !== channelId);
        return [...next, { channelId, title: item.title, preview: item.body }].slice(-3);
      });
    };
    socket.on('notification', onNote);
    return () => {
      socket.off('notification', onNote);
    };
  }, [pathname]);

  if (popups.length === 0) return null;

  return (
    <div className="pointer-events-none fixed right-4 bottom-4 z-50 flex flex-col-reverse gap-3">
      {popups.map((popup) => (
        <ChatPopupWindow
          key={popup.channelId}
          popup={popup}
          onClose={() =>
            setPopups((current) => current.filter((item) => item.channelId !== popup.channelId))
          }
        />
      ))}
    </div>
  );
}

function ChatPopupWindow({ popup, onClose }: { popup: ChatPopupItem; onClose: () => void }) {
  const me = useCurrentUser();
  const client = useQueryClient();
  const [body, setBody] = useState('');
  const scroller = useRef<HTMLUListElement>(null);
  const messages = useQuery({
    queryKey: ['chat', 'messages', popup.channelId],
    queryFn: async () =>
      (await apiRequest<ChatMessageItem[]>(`/chat/channels/${popup.channelId}/messages`)).data,
  });
  const send = useMutation({
    mutationFn: async () =>
      apiRequest(`/chat/channels/${popup.channelId}/messages`, {
        method: 'POST',
        body: { body },
      }),
    onSuccess: async () => {
      setBody('');
      await client.invalidateQueries({ queryKey: ['chat'] });
    },
  });

  useEffect(() => {
    const socket = getSocket();
    socket.emit('joinChannel', { channelId: popup.channelId });
    const onMessage = (item: ChatMessageItem) => {
      if (item.channelId !== popup.channelId) return;
      void client.invalidateQueries({ queryKey: ['chat', 'messages', popup.channelId] });
    };
    socket.on('chat.message', onMessage);
    return () => {
      socket.off('chat.message', onMessage);
    };
  }, [client, popup.channelId]);

  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight });
  }, [messages.data]);

  return (
    <section
      className="pointer-events-auto flex h-[26rem] w-80 flex-col overflow-hidden rounded-xl border bg-card shadow-xl"
      aria-label={`${popup.title} chat`}
    >
      <header className="flex items-center gap-2 border-b bg-primary px-3 py-2 text-primary-foreground">
        <UserAvatar name={popup.title} size="sm" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{popup.title}</p>
          <p className="truncate text-[11px] text-primary-foreground/80">New message</p>
        </div>
        <Link
          href={`/chat?channel=${popup.channelId}`}
          className="rounded p-1 hover:bg-primary-foreground/10"
          aria-label="Open full chat"
          onClick={onClose}
        >
          <MessageCircle className="size-4" />
        </Link>
        <button
          type="button"
          className="rounded p-1 hover:bg-primary-foreground/10"
          aria-label="Close chat popup"
          onClick={onClose}
        >
          <X className="size-4" />
        </button>
      </header>
      <ul
        ref={scroller}
        className="min-h-0 flex-1 space-y-2 overflow-y-auto bg-background px-3 py-2"
      >
        {(messages.data ?? []).slice(-30).map((item) => {
          const mine = item.author.id === me.id;
          return (
            <li key={item.id} className={cn('flex', mine ? 'justify-end' : 'justify-start')}>
              <div
                className={cn(
                  'max-w-[85%] rounded-2xl px-3 py-1.5 text-sm',
                  mine ? 'bg-primary text-primary-foreground' : 'border bg-card',
                )}
              >
                {!mine ? <p className="text-[11px] font-medium">{item.author.name}</p> : null}
                <p>{item.deletedAt ? 'Message deleted' : item.body}</p>
                <p
                  className={cn(
                    'mt-0.5 text-[10px]',
                    mine ? 'text-primary-foreground/70' : 'text-muted-foreground',
                  )}
                >
                  {formatTime(item.createdAt)}
                </p>
              </div>
            </li>
          );
        })}
        {messages.data?.length === 0 ? (
          <li className="text-xs text-muted-foreground">{popup.preview}</li>
        ) : null}
      </ul>
      <form
        className="flex gap-2 border-t p-2"
        onSubmit={(event) => {
          event.preventDefault();
          if (body.trim()) void send.mutateAsync();
        }}
      >
        <Input
          value={body}
          onChange={(event) => setBody(event.target.value)}
          placeholder="Type a message"
          aria-label={`Reply to ${popup.title}`}
        />
        <Button type="submit" size="sm">
          Send
        </Button>
      </form>
    </section>
  );
}
