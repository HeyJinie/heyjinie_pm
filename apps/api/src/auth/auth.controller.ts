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
import type {
  AuthUser,
  LoginResponse,
  RecoveryCodes,
  SessionSummary,
  TwoFactorSetup,
} from '@hey/shared-types';
import {
  acceptInvitationSchema,
  changePasswordSchema,
  disableTwoFactorSchema,
  enableTwoFactorSchema,
  regenerateRecoveryCodesSchema,
  verifyTwoFactorSchema,
  type DisableTwoFactorInput,
  type EnableTwoFactorInput,
  type RegenerateRecoveryCodesInput,
  type VerifyTwoFactorInput,
  forgotPasswordSchema,
  loginSchema,
  quickLoginSchema,
  resetPasswordSchema,
  type AcceptInvitationInput,
  type ChangePasswordInput,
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
import { TwoFactorService } from './two-factor.service';

const MINUTE = 60_000;

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly sessions: SessionService,
    private readonly twoFactor: TwoFactorService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  @Public()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 10, ttl: MINUTE } })
  @ApiOperation({
    summary: 'Sign in with email and password. Sets the session cookie, or returns a 2FA challenge',
  })
  async login(
    @Body(new ZodValidationPipe(loginSchema)) body: LoginInput,
    @Req() req: AuthenticatedRequest,
    @Res({ passthrough: true }) res: Response,
  ): Promise<LoginResponse> {
    const result = await this.auth.login(body, requestMeta(req));
    if ('challenge' in result) {
      // No cookie yet: the second step (POST /auth/2fa/verify) creates the session.
      return {
        twoFactorRequired: true,
        challengeToken: result.challenge.challengeToken,
        expiresAt: result.challenge.expiresAt.toISOString(),
      };
    }
    setAuthCookies(res, this.config, result.session);
    return { user: result.user };
  }

  // ----- Two-factor sign-in (P1-10) -----

  @Public()
  @Post('2fa/verify')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 10, ttl: MINUTE } })
  @ApiOperation({ summary: 'Second sign-in step: a 6-digit code or a recovery code' })
  async verifyTwoFactor(
    @Body(new ZodValidationPipe(verifyTwoFactorSchema)) body: VerifyTwoFactorInput,
    @Req() req: AuthenticatedRequest,
    @Res({ passthrough: true }) res: Response,
  ): Promise<{ user: AuthUser }> {
    const { userId, session } = await this.twoFactor.verify(body, requestMeta(req));
    setAuthCookies(res, this.config, session);
    return { user: await this.auth.me(userId) };
  }

  @Post('2fa/setup')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Start 2FA setup: a secret and QR code URL (2FA stays off until enabled)',
  })
  setupTwoFactor(@CurrentAuth() auth: AuthContext): Promise<TwoFactorSetup> {
    return this.twoFactor.setup(auth);
  }

  @Post('2fa/enable')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Confirm a code to turn 2FA on; returns recovery codes once' })
  enableTwoFactor(
    @CurrentAuth() auth: AuthContext,
    @Body(new ZodValidationPipe(enableTwoFactorSchema)) body: EnableTwoFactorInput,
    @Req() req: AuthenticatedRequest,
  ): Promise<RecoveryCodes> {
    return this.twoFactor.enable(auth, body.code, requestMeta(req));
  }

  @Post('2fa/disable')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Turn 2FA off (password and a current code required)' })
  async disableTwoFactor(
    @CurrentAuth() auth: AuthContext,
    @Body(new ZodValidationPipe(disableTwoFactorSchema)) body: DisableTwoFactorInput,
    @Req() req: AuthenticatedRequest,
  ): Promise<{ twoFactorEnabled: false }> {
    await this.twoFactor.disable(auth, body, requestMeta(req));
    return { twoFactorEnabled: false };
  }

  @Post('2fa/recovery-codes')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Replace recovery codes (a current code required)' })
  regenerateRecoveryCodes(
    @CurrentAuth() auth: AuthContext,
    @Body(new ZodValidationPipe(regenerateRecoveryCodesSchema)) body: RegenerateRecoveryCodesInput,
    @Req() req: AuthenticatedRequest,
  ): Promise<RecoveryCodes> {
    return this.twoFactor.regenerateRecoveryCodes(auth, body.code, requestMeta(req));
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

  @Post('change-password')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Change the signed-in password, including after a temporary password' })
  async changePassword(
    @CurrentAuth() auth: AuthContext,
    @Body(new ZodValidationPipe(changePasswordSchema)) body: ChangePasswordInput,
    @Req() req: AuthenticatedRequest,
  ): Promise<void> {
    await this.auth.changePassword(auth, body, requestMeta(req));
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
