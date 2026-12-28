'use client';

import { io, type Socket } from 'socket.io-client';
import { apiRequest } from '@/lib/api-client';

let socket: Socket | null = null;

/**
 * The live connection (chat, board updates, presence). In production the API
 * is on another domain (Railway) than the web app (Vercel), so the session
 * cookie cannot reach it: before every (re)connect we fetch a one-minute
 * ticket through the web app's /api proxy and send it in the handshake.
 * Locally both are on localhost, where the cookie would also work.
 */
export function getSocket(): Socket {
  if (!socket) {
    socket = io(process.env.NEXT_PUBLIC_SOCKET_ORIGIN ?? 'http://localhost:4000', {
      withCredentials: true,
      path: '/socket.io',
      transports: ['websocket', 'polling'],
      auth: (callback) => {
        apiRequest<{ ticket: string }>('/realtime/ticket', { method: 'POST' })
          .then((res) => callback({ ticket: res.data.ticket }))
          // Not signed in or API down: connect without a ticket and let the
          // server refuse; Socket.IO retries with a fresh ticket later.
          .catch(() => callback({}));
      },
    });
  }
  return socket;
}
