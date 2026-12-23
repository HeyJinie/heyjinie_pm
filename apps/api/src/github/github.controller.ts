import { Body, Controller, Get, Headers, Param, Post, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { PermissionKey } from '@hey/shared-types';
import {
  linkTicketGithubSchema,
  localGithubInstallSchema,
  mapProjectRepositorySchema,
  type LinkTicketGithubInput,
  type LocalGithubInstallInput,
  type MapProjectRepositoryInput,
} from '@hey/shared-validation';
import type { Request } from 'express';
import { CurrentAuth, Public, type AuthContext } from '../auth/auth-context';
import { AppException } from '../common/http/app-exception';
import { RawResponse } from '../common/http/response-envelope.interceptor';
import { ZodValidationPipe } from '../common/validation/zod-validation.pipe';
import { CurrentPermissions } from '../permissions/current-permissions';
import { RequirePermissions } from '../permissions/permissions.guard';
import { GithubService } from './github.service';

@ApiTags('integrations')
@Controller()
export class GithubController {
  constructor(private readonly github: GithubService) {}

  @Get('integrations/github')
  @RequirePermissions('integrations.manage')
  list(@CurrentAuth() auth: AuthContext) {
    return this.github.list(auth);
  }

  @Get('integrations/github/health')
  health(@CurrentAuth() auth: AuthContext) {
    return this.github.health(auth);
  }

  @Get('integrations/github/install-url')
  @RequirePermissions('integrations.manage')
  installUrl() {
    return this.github.installUrl();
  }

  @Post('integrations/github/installations')
  @RequirePermissions('integrations.manage')
  localInstall(
    @CurrentAuth() auth: AuthContext,
    @CurrentPermissions() permissions: Set<PermissionKey>,
    @Body(new ZodValidationPipe(localGithubInstallSchema)) body: LocalGithubInstallInput,
  ) {
    return this.github.localInstall(auth, body, permissions);
  }

  @Post('integrations/github/repositories')
  @RequirePermissions('integrations.manage')
  mapRepo(
    @CurrentAuth() auth: AuthContext,
    @CurrentPermissions() permissions: Set<PermissionKey>,
    @Body(new ZodValidationPipe(mapProjectRepositorySchema)) body: MapProjectRepositoryInput,
  ) {
    return this.github.mapRepository(auth, body, permissions);
  }

  @Post('integrations/github/webhook')
  @Public()
  @RawResponse()
  async webhook(
    @Req() req: Request & { rawBody?: Buffer },
    @Headers('x-hub-signature-256') signature: string | undefined,
    @Headers('x-github-delivery') deliveryId: string | undefined,
    @Headers('x-github-event') eventName: string | undefined,
  ) {
    if (!req.rawBody) {
      throw AppException.unauthenticated('Invalid GitHub signature.');
    }
    const raw = req.rawBody;
    if (!this.github.verifySignature(raw, signature)) {
      throw AppException.unauthenticated('Invalid GitHub signature.');
    }
    if (!deliveryId || !eventName)
      throw AppException.validation([{ path: 'delivery', message: 'Missing GitHub headers' }]);
    return this.github.acceptWebhook({
      deliveryId,
      eventName,
      payload: req.body,
    });
  }

  @Get('tickets/:id/github')
  @RequirePermissions('tickets.read')
  links(
    @CurrentAuth() auth: AuthContext,
    @CurrentPermissions() permissions: Set<PermissionKey>,
    @Param('id') id: string,
  ) {
    return this.github.ticketLinks(auth, id, permissions);
  }

  @Post('tickets/:id/github')
  @RequirePermissions('tickets.update')
  link(
    @CurrentAuth() auth: AuthContext,
    @CurrentPermissions() permissions: Set<PermissionKey>,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(linkTicketGithubSchema)) body: LinkTicketGithubInput,
  ) {
    return this.github.linkTicket(auth, id, body, permissions);
  }
}
