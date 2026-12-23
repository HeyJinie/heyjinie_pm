import { Module, RequestMethod } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { LoggerModule } from 'nestjs-pino';
import { HttpExceptionFilter } from './common/http/http-exception.filter';
import { REQUEST_ID_HEADER, resolveRequestId } from './common/http/request-id';
import { ResponseEnvelopeInterceptor } from './common/http/response-envelope.interceptor';
import { APP_CONFIG, AppConfigModule, type AppConfig } from './config/config.module';
import { HealthModule } from './health/health.module';
import { PrismaModule } from './prisma/prisma.module';
import { REDIS, RedisModule } from './redis/redis.module';
import type Redis from 'ioredis';
import { AuditModule } from './audit/audit.module';
import { DashboardModule } from './dashboard/dashboard.module';
import { AuthGuard } from './auth/auth.guard';
import { AuthModule } from './auth/auth.module';
import { CsrfGuard } from './auth/csrf.guard';
import { FailOpenThrottlerStorage } from './common/throttling/fail-open-throttler.storage';
import { MailModule } from './mail/mail.module';
import { TenancyModule } from './common/tenancy/tenancy.module';
import { DepartmentsModule } from './departments/departments.module';
import { OrganizationModule } from './organization/organization.module';
import { PermissionsGuard } from './permissions/permissions.guard';
import { PermissionsModule } from './permissions/permissions.module';
import { RolesModule } from './roles/roles.module';
import { ProjectsModule } from './projects/projects.module';
import { TeamsModule } from './teams/teams.module';
import { ScrumModule } from './scrum/scrum.module';
import { TicketsModule } from './tickets/tickets.module';
import { UsersModule } from './users/users.module';
import { WorkflowsModule } from './workflows/workflows.module';
import { RealtimeModule } from './realtime/realtime.module';
import { NotificationsModule } from './notifications/notifications.module';
import { TimeModule } from './time/time.module';
import { ChatModule } from './chat/chat.module';
import { AutomationModule } from './automation/automation.module';
import { GithubModule } from './github/github.module';
import { AiModule } from './ai/ai.module';
import { ReportsModule } from './reports/reports.module';
import { EventsModule } from './events/events.module';

@Module({
  imports: [
    AppConfigModule,
    LoggerModule.forRootAsync({
      inject: [APP_CONFIG],
      useFactory: (config: AppConfig) => ({
        // Express 5 route syntax; the library default ("*") triggers a legacy-path warning.
        forRoutes: [{ path: '{*path}', method: RequestMethod.ALL }],
        pinoHttp: {
          level: config.LOG_LEVEL,
          genReqId: (req, res) => {
            const id = resolveRequestId(req);
            res.setHeader(REQUEST_ID_HEADER, id);
            return id;
          },
          customProps: () => ({ service: 'api' }),
          // Never log credentials, session cookies or tokens (PRD 9.1, 9.3).
          redact: {
            paths: [
              'req.headers.authorization',
              'req.headers.cookie',
              'res.headers["set-cookie"]',
              '*.password',
              '*.passwordHash',
              '*.token',
            ],
            censor: '[redacted]',
          },
          autoLogging: { ignore: (req) => req.url?.startsWith('/api/v1/health') ?? false },
          transport:
            config.NODE_ENV === 'development'
              ? {
                  target: 'pino-pretty',
                  options: { singleLine: true, translateTime: 'SYS:HH:MM:ss' },
                }
              : undefined,
        },
      }),
    }),
    ThrottlerModule.forRootAsync({
      inject: [REDIS, APP_CONFIG],
      useFactory: (redis: Redis, config: AppConfig) => ({
        // Default per client IP; auth routes set stricter limits with @Throttle.
        throttlers: [{ name: 'default', ttl: 60_000, limit: 300 }],
        storage: new FailOpenThrottlerStorage(redis),
        skipIf: () => !config.RATE_LIMIT_ENABLED,
      }),
    }),
    PrismaModule,
    RedisModule,
    AuditModule,
    MailModule,
    PermissionsModule,
    TenancyModule,
    AuthModule,
    OrganizationModule,
    UsersModule,
    RolesModule,
    DepartmentsModule,
    TeamsModule,
    ProjectsModule,
    WorkflowsModule,
    TicketsModule,
    ScrumModule,
    DashboardModule,
    RealtimeModule,
    NotificationsModule,
    TimeModule,
    ChatModule,
    AutomationModule,
    GithubModule,
    AiModule,
    ReportsModule,
    EventsModule,
    HealthModule,
  ],
  providers: [
    // Global guards run in this order: rate limit, authenticate, CSRF, permissions.
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: AuthGuard },
    { provide: APP_GUARD, useClass: CsrfGuard },
    { provide: APP_GUARD, useClass: PermissionsGuard },
    { provide: APP_FILTER, useClass: HttpExceptionFilter },
    { provide: APP_INTERCEPTOR, useClass: ResponseEnvelopeInterceptor },
  ],
})
export class AppModule {}
