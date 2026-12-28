'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { getSocket, realtimeMode } from './socket';

/** How often screens refresh when there is no live connection (polling mode). */
export const POLL_INTERVAL_MS = 10_000;

/** Keeps a live socket open so colleagues can see who is online. */
export function PresenceSocket() {
  const client = useQueryClient();

  useEffect(() => {
    if (realtimeMode() === 'polling') {
      // No live socket: refresh chat, notifications and boards on a timer, only
      // while the tab is visible.
      const timer = setInterval(() => {
        if (document.visibilityState !== 'visible') return;
        for (const key of [['notifications'], ['chat'], ['board']]) {
          void client.invalidateQueries({ queryKey: key });
        }
      }, POLL_INTERVAL_MS);
      return () => clearInterval(timer);
    }
    const socket = getSocket();
    const refresh = () => {
      void client.invalidateQueries({ queryKey: ['chat', 'contacts'] });
    };
    socket.on('presence', refresh);
    socket.on('chat.message', refresh);
    return () => {
      socket.off('presence', refresh);
      socket.off('chat.message', refresh);
    };
  }, [client]);

  return null;
}
