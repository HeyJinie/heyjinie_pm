import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { AuthUser, SessionSummary } from '@hey/shared-types';
import {
  acceptInvitationSchema,
  forgotPasswordSchema,
  loginSchema,
  quickLoginSchema,
  resetPasswordSchema,
  type AcceptInvitationInput,
  type ForgotPasswordInput,
  type LoginInput,
  type QuickLoginInput,
  type ResetPasswordInput,
} from '@hey/shared-validation';
import type { Response } from 'express';
import { AppException } from '../common/http/app-exception';
import { requestMeta } from '../common/http/request-context';
import { ZodValidationPipe } from '../common/validation/zod-validation.pipe';
import { APP_CONFIG, type AppConfig } from '../config/config.module';
import { CurrentAuth, Public, type AuthContext, type AuthenticatedRequest } from './auth-context';
import { AuthService } from './auth.service';
import { clearAuthCookies, setAuthCookies, setCsrfCookie } from './cookies';
import { SessionService } from './session.service';

const MINUTE = 60_000;

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly sessions: SessionService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  @Public()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 10, ttl: MINUTE } })
  @ApiOperation({ summary: 'Sign in with email and password; sets the session cookie' })
  async login(
    @Body(new ZodValidationPipe(loginSchema)) body: LoginInput,
    @Req() req: AuthenticatedRequest,
    @Res({ passthrough: true }) res: Response,
  ): Promise<{ user: AuthUser }> {
    const { user, session } = await this.auth.login(body, requestMeta(req));
    setAuthCookies(res, this.config, session);
    return { user };
  }

  @Public()
  @Get('quick-login-users')
  @ApiOperation({ summary: 'Local testing: list every account for the login screen' })
  listQuickLoginUsers() {
    return this.auth.listQuickLoginUsers();
  }

  @Public()
  @Post('quick-login')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 30, ttl: MINUTE } })
  @ApiOperation({ summary: 'Local testing: sign in as an active user without a password' })
  async quickLogin(
    @Body(new ZodValidationPipe(quickLoginSchema)) body: QuickLoginInput,
    @Req() req: AuthenticatedRequest,
    @Res({ passthrough: true }) res: Response,
  ): Promise<{ user: AuthUser }> {
    const { user, session } = await this.auth.quickLogin(body, requestMeta(req));
    setAuthCookies(res, this.config, session);
    return { user };
  }

  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Revoke the current session and clear cookies' })
  async logout(
    @CurrentAuth() auth: AuthContext,
    @Req() req: AuthenticatedRequest,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    await this.auth.logout(auth, requestMeta(req));
    clearAuthCookies(res, this.config);
  }

  @Get('me')
  @ApiOperation({ summary: 'The signed-in user; also refreshes the CSRF cookie' })
  async me(
    @CurrentAuth() auth: AuthContext,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthUser> {
    setCsrfCookie(res, this.config, auth.sessionId);
    return this.auth.me(auth.userId);
  }

  @Public()
  @Post('forgot-password')
  @HttpCode(HttpStatus.ACCEPTED)
  @Throttle({ default: { limit: 5, ttl: MINUTE } })
  @ApiOperation({ summary: 'Email a reset link if the account exists (always 202)' })
  async forgotPassword(
    @Body(new ZodValidationPipe(forgotPasswordSchema)) body: ForgotPasswordInput,
    @Req() req: AuthenticatedRequest,
  ): Promise<{ accepted: true }> {
    await this.auth.forgotPassword(body, requestMeta(req));
    return { accepted: true };
  }

  @Public()
  @Post('reset-password')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Throttle({ default: { limit: 10, ttl: MINUTE } })
  @ApiOperation({ summary: 'Set a new password with a reset token; revokes all sessions' })
  async resetPassword(
    @Body(new ZodValidationPipe(resetPasswordSchema)) body: ResetPasswordInput,
    @Req() req: AuthenticatedRequest,
  ): Promise<void> {
    await this.auth.resetPassword(body, requestMeta(req));
  }

  @Public()
  @Post('accept-invitation')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 10, ttl: MINUTE } })
  @ApiOperation({ summary: 'Activate an invited account and sign in' })
  async acceptInvitation(
    @Body(new ZodValidationPipe(acceptInvitationSchema)) body: AcceptInvitationInput,
    @Req() req: AuthenticatedRequest,
    @Res({ passthrough: true }) res: Response,
  ): Promise<{ user: AuthUser }> {
    const { user, session } = await this.auth.acceptInvitation(body, requestMeta(req));
    setAuthCookies(res, this.config, session);
    return { user };
  }

  @Get('sessions')
  @ApiOperation({ summary: "The caller's active sessions (devices)" })
  listSessions(@CurrentAuth() auth: AuthContext): Promise<SessionSummary[]> {
    return this.sessions.listActive(auth);
  }

  @Delete('sessions/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Sign out one of your own sessions' })
  async revokeSession(
    @CurrentAuth() auth: AuthContext,
    @Param('id', new ParseUUIDPipe()) id: string,
  ): Promise<void> {
    const revoked = await this.sessions.revokeOwn(auth.userId, id);
    if (!revoked) throw AppException.notFound('Session not found.');
  }
}
