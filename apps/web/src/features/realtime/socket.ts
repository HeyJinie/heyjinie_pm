'use client';

import { io, type Socket } from 'socket.io-client';

let socket: Socket | null = null;

export function getSocket(): Socket {
  if (!socket) {
    socket = io(process.env.NEXT_PUBLIC_SOCKET_ORIGIN ?? 'http://localhost:4000', {
      withCredentials: true,
      path: '/socket.io',
      transports: ['websocket', 'polling'],
    });
  }
  return socket;
}
