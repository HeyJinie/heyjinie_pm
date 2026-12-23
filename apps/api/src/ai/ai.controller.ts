import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { PermissionKey } from '@hey/shared-types';
import {
  aiDraftSchema,
  decideAiProposalSchema,
  type AiDraftInput,
  type DecideAiProposalInput,
} from '@hey/shared-validation';
import { CurrentAuth, type AuthContext, type AuthenticatedRequest } from '../auth/auth-context';
import { requestMeta } from '../common/http/request-context';
import { ZodValidationPipe } from '../common/validation/zod-validation.pipe';
import { CurrentPermissions } from '../permissions/current-permissions';
import { RequirePermissions } from '../permissions/permissions.guard';
import { AiService } from './ai.service';

@ApiTags('ai')
@Controller('ai')
export class AiController {
  constructor(private readonly ai: AiService) {}

  @Get('status')
  @RequirePermissions('ai.use')
  status(@CurrentAuth() auth: AuthContext) {
    return this.ai.status(auth);
  }

  @Get('conversations')
  @RequirePermissions('ai.use')
  conversations(@CurrentAuth() auth: AuthContext) {
    return this.ai.conversations(auth);
  }

  @Get('conversations/:id')
  @RequirePermissions('ai.use')
  messages(@CurrentAuth() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.ai.messages(auth, id);
  }

  @Get('proposals')
  @RequirePermissions('ai.use')
  proposals(@CurrentAuth() auth: AuthContext) {
    return this.ai.proposals(auth);
  }

  @Post('drafts')
  @RequirePermissions('ai.use')
  draft(
    @CurrentAuth() auth: AuthContext,
    @CurrentPermissions() permissions: Set<PermissionKey>,
    @Body(new ZodValidationPipe(aiDraftSchema)) body: AiDraftInput,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.ai.draft(auth, body, permissions, requestMeta(req));
  }

  @Post('proposals/:id/decide')
  @RequirePermissions('ai.use')
  decide(
    @CurrentAuth() auth: AuthContext,
    @CurrentPermissions() permissions: Set<PermissionKey>,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(decideAiProposalSchema)) body: DecideAiProposalInput,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.ai.decide(auth, id, body, permissions, requestMeta(req));
  }
}
