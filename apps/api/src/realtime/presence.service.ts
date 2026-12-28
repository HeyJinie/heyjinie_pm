import { Injectable } from '@nestjs/common';

/**
 * Tracks who currently has the app open. A user stays online while any of
 * their sockets is connected, including several browser tabs.
 */
@Injectable()
export class PresenceService {
  private readonly sockets = new Map<string, Set<string>>();
  private readonly lastSeen = new Map<string, Date>();

  connect(userId: string, socketId: string): void {
    const current = this.sockets.get(userId) ?? new Set<string>();
    current.add(socketId);
    this.sockets.set(userId, current);
  }

  disconnect(userId: string, socketId: string, at = new Date()): void {
    const current = this.sockets.get(userId);
    if (!current) {
      this.lastSeen.set(userId, at);
      return;
    }
    current.delete(socketId);
    if (current.size === 0) {
      this.sockets.delete(userId);
      this.lastSeen.set(userId, at);
    }
  }

  isOnline(userId: string): boolean {
    return (this.sockets.get(userId)?.size ?? 0) > 0;
  }

  lastSeenAt(userId: string): Date | null {
    return this.lastSeen.get(userId) ?? null;
  }
}
