'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { NotificationItem } from '@hey/shared-types';
import { Bell } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { apiRequest } from '@/lib/api-client';
import { getSocket } from '@/features/realtime/socket';

export function NotificationBell() {
  const client = useQueryClient();
  const [open, setOpen] = useState(false);
  const unread = useQuery({
    queryKey: ['notifications', 'unread'],
    queryFn: async () => (await apiRequest<{ count: number }>('/notifications/unread-count')).data,
  });
  const list = useQuery({
    queryKey: ['notifications'],
    queryFn: async () => (await apiRequest<NotificationItem[]>('/notifications')).data,
    enabled: open,
  });
  const mark = useMutation({
    mutationFn: async (id: string) => apiRequest(`/notifications/${id}/read`, { method: 'POST' }),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ['notifications'] });
    },
  });

  useEffect(() => {
    const socket = getSocket();
    const onNote = () => {
      void client.invalidateQueries({ queryKey: ['notifications'] });
    };
    socket.on('notification', onNote);
    return () => {
      socket.off('notification', onNote);
    };
  }, [client]);

  return (
    <div className="relative">
      <Button
        variant="ghost"
        size="icon"
        aria-label="Notifications"
        onClick={() => setOpen((value) => !value)}
      >
        <Bell />
        {(unread.data?.count ?? 0) > 0 ? (
          <span className="absolute right-1 top-1 size-2 rounded-full bg-destructive" />
        ) : null}
      </Button>
      {open ? (
        <div className="absolute right-0 z-40 mt-2 w-80 rounded-md border bg-card p-3 shadow-lg">
          <div className="mb-2 flex items-center justify-between">
            <p className="text-sm font-medium">Notifications</p>
            <Link href="/notifications" className="text-xs text-muted-foreground hover:underline">
              Preferences
            </Link>
          </div>
          <ul className="max-h-80 space-y-2 overflow-y-auto text-sm">
            {(list.data ?? []).map((item) => (
              <li key={item.id} className={item.readAt ? 'opacity-70' : ''}>
                {item.href ? (
                  <Link href={item.href} className="font-medium hover:underline">
                    {item.title}
                  </Link>
                ) : (
                  <p className="font-medium">{item.title}</p>
                )}
                <p className="text-xs text-muted-foreground">{item.body}</p>
                {!item.readAt ? (
                  <button
                    type="button"
                    className="text-xs underline"
                    onClick={() => mark.mutate(item.id)}
                  >
                    Mark read
                  </button>
                ) : null}
              </li>
            ))}
            {list.data?.length === 0 ? (
              <li className="text-muted-foreground">No notifications yet.</li>
            ) : null}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
