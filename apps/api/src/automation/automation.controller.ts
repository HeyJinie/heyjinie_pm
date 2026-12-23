import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { PermissionKey } from '@hey/shared-types';
import {
  createAutomationRuleSchema,
  testAutomationRuleSchema,
  updateAutomationRuleSchema,
  type CreateAutomationRuleInput,
  type TestAutomationRuleInput,
  type UpdateAutomationRuleInput,
} from '@hey/shared-validation';
import { CurrentAuth, type AuthContext, type AuthenticatedRequest } from '../auth/auth-context';
import { requestMeta } from '../common/http/request-context';
import { ZodValidationPipe } from '../common/validation/zod-validation.pipe';
import { CurrentPermissions } from '../permissions/current-permissions';
import { RequirePermissions } from '../permissions/permissions.guard';
import { AutomationService } from './automation.service';

@ApiTags('automation')
@Controller('automation')
export class AutomationController {
  constructor(private readonly automation: AutomationService) {}

  @Get('rules')
  @RequirePermissions('automation.manage')
  list(@CurrentAuth() auth: AuthContext) {
    return this.automation.list(auth);
  }

  @Post('rules')
  @RequirePermissions('automation.manage')
  create(
    @CurrentAuth() auth: AuthContext,
    @CurrentPermissions() permissions: Set<PermissionKey>,
    @Body(new ZodValidationPipe(createAutomationRuleSchema)) body: CreateAutomationRuleInput,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.automation.create(auth, body, permissions, requestMeta(req));
  }

  @Patch('rules/:id')
  @RequirePermissions('automation.manage')
  update(
    @CurrentAuth() auth: AuthContext,
    @CurrentPermissions() permissions: Set<PermissionKey>,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(updateAutomationRuleSchema)) body: UpdateAutomationRuleInput,
  ) {
    return this.automation.update(auth, id, body, permissions);
  }

  @Post('rules/:id/test')
  @RequirePermissions('automation.manage')
  test(
    @CurrentAuth() auth: AuthContext,
    @CurrentPermissions() permissions: Set<PermissionKey>,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(testAutomationRuleSchema)) body: TestAutomationRuleInput,
  ) {
    return this.automation.test(auth, id, body, permissions);
  }

  @Get('executions')
  @RequirePermissions('automation.manage')
  executions(@CurrentAuth() auth: AuthContext, @Query('ruleId') ruleId?: string) {
    return this.automation.executions(auth, ruleId);
  }
}
