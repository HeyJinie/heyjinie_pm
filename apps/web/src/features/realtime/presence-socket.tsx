'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { getSocket } from './socket';

/** Keeps a live socket open so colleagues can see who is online. */
export function PresenceSocket() {
  const client = useQueryClient();

  useEffect(() => {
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
