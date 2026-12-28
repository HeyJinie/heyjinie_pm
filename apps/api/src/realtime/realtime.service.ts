import { Injectable } from '@nestjs/common';
import type { Server } from 'socket.io';

@Injectable()
export class RealtimeService {
  private server: Server | null = null;

  attach(server: Server): void {
    this.server = server;
  }

  emitToProject(projectId: string, event: string, payload: unknown): void {
    this.server?.to(`project:${projectId}`).emit(event, payload);
  }

  emitToUser(userId: string, event: string, payload: unknown): void {
    this.server?.to(`user:${userId}`).emit(event, payload);
  }

  emitToChannel(channelId: string, event: string, payload: unknown): void {
    this.server?.to(`channel:${channelId}`).emit(event, payload);
  }

  emitToOrganization(organizationId: string, event: string, payload: unknown): void {
    this.server?.to(`org:${organizationId}`).emit(event, payload);
  }
}
