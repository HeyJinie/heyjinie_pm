import { afterEach, describe, expect, it, vi } from 'vitest';

/**
 * TDD spec: when the API runs as Vercel functions there is no live socket
 * server. NEXT_PUBLIC_REALTIME=polling makes the app skip the socket (a no-op
 * stand-in keeps every screen working) and refresh its data on a timer instead.
 */
describe('realtime mode', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it('defaults to live sockets', async () => {
    const { realtimeMode } = await import('./socket');
    expect(realtimeMode()).toBe('socket');
  });

  it('switches to polling with NEXT_PUBLIC_REALTIME=polling', async () => {
    vi.stubEnv('NEXT_PUBLIC_REALTIME', 'polling');
    const { realtimeMode } = await import('./socket');
    expect(realtimeMode()).toBe('polling');
  });

  it('gives screens a harmless stand-in socket while polling', async () => {
    vi.stubEnv('NEXT_PUBLIC_REALTIME', 'polling');
    const { getSocket } = await import('./socket');
    const socket = getSocket();
    const handler = vi.fn();
    expect(() => {
      socket.on('chat.message', handler);
      socket.emit('joinChannel', { channelId: 'c1' });
      socket.off('chat.message', handler);
    }).not.toThrow();
    expect(handler).not.toHaveBeenCalled();
    expect(socket.connected).toBe(false);
  });
});
