import { Controller, HttpCode, HttpStatus, Inject, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentAuth, type AuthContext } from '../auth/auth-context';
import { APP_CONFIG, type AppConfig } from '../config/config.module';
import { issueRealtimeTicket } from './realtime-ticket';

@ApiTags('realtime')
@Controller('realtime')
export class RealtimeController {
  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  /**
   * A one-minute ticket for opening the live connection on the API's domain.
   * Called through the web app's proxy, so it is protected by the session
   * cookie and CSRF like any other request (POST on purpose).
   */
  @Post('ticket')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Short-lived ticket for the Socket.IO handshake (cross-domain hosting)',
  })
  ticket(@CurrentAuth() auth: AuthContext): { ticket: string; expiresAt: string } {
    const { ticket, expiresAt } = issueRealtimeTicket(auth.sessionId, this.config.SESSION_SECRET);
    return { ticket, expiresAt: expiresAt.toISOString() };
  }
}
