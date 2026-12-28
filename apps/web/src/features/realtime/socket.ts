'use client';

import { io, type Socket } from 'socket.io-client';
import { apiRequest } from '@/lib/api-client';

let socket: Socket | null = null;

export type RealtimeMode = 'socket' | 'polling';

/**
 * "polling" is for an API that runs as serverless functions (Vercel), which
 * cannot hold a live connection open: screens refresh on a timer instead.
 */
export function realtimeMode(): RealtimeMode {
  return process.env.NEXT_PUBLIC_REALTIME === 'polling' ? 'polling' : 'socket';
}

/** Stand-in with the Socket methods screens use; it never connects or emits events. */
function createOfflineSocket(): Socket {
  const offline = {
    connected: false,
    on: () => offline,
    off: () => offline,
    emit: () => offline,
    connect: () => offline,
    disconnect: () => offline,
  };
  return offline as unknown as Socket;
}

/**
 * The live connection (chat, board updates, presence). In production the API
 * is on another domain than the web app, so the session cookie cannot reach
 * it: before every (re)connect we fetch a one-minute ticket through the web
 * app's /api proxy and send it in the handshake. Locally both are on
 * localhost, where the cookie would also work.
 */
export function getSocket(): Socket {
  if (!socket) {
    if (realtimeMode() === 'polling') {
      socket = createOfflineSocket();
      return socket;
    }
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
