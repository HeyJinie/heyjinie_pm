import { Module } from '@nestjs/common';
import { AuthController } from './auth.controller';
import { AuthGuard } from './auth.guard';
import { AuthService } from './auth.service';
import { CsrfGuard } from './csrf.guard';
import { LoginAttemptsService } from './login-attempts.service';
import { PasswordService } from './password.service';
import { SessionService } from './session.service';

/** AuthGuard and CsrfGuard are registered globally in AppModule, in order. */
@Module({
  controllers: [AuthController],
  providers: [
    AuthService,
    PasswordService,
    SessionService,
    LoginAttemptsService,
    AuthGuard,
    CsrfGuard,
  ],
  exports: [PasswordService, SessionService, AuthGuard, CsrfGuard],
})
export class AuthModule {}
