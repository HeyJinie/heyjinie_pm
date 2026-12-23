import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Req,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { PermissionKey, WorkflowDetail } from '@hey/shared-types';
import {
  createWorkflowStatusSchema,
  createWorkflowTransitionSchema,
  deleteWorkflowStatusSchema,
  updateWorkflowStatusSchema,
  type CreateWorkflowStatusInput,
  type CreateWorkflowTransitionInput,
  type DeleteWorkflowStatusInput,
  type UpdateWorkflowStatusInput,
} from '@hey/shared-validation';
import { CurrentAuth, type AuthContext, type AuthenticatedRequest } from '../auth/auth-context';
import { requestMeta } from '../common/http/request-context';
import { ZodValidationPipe } from '../common/validation/zod-validation.pipe';
import { CurrentPermissions } from '../permissions/current-permissions';
import { RequirePermissions } from '../permissions/permissions.guard';
import { WorkflowsService } from './workflows.service';

const uuid = new ParseUUIDPipe();

@ApiTags('workflows')
@Controller('projects/:id/workflow')
export class WorkflowsController {
  constructor(private readonly workflows: WorkflowsService) {}

  @Get()
  @RequirePermissions('projects.read')
  get(
    @CurrentAuth() auth: AuthContext,
    @CurrentPermissions() permissions: Set<PermissionKey>,
    @Param('id') id: string,
  ): Promise<WorkflowDetail> {
    return this.workflows.getForProject(auth, id, permissions);
  }

  @Post('statuses')
  @RequirePermissions('tickets.manage_fields')
  addStatus(
    @CurrentAuth() auth: AuthContext,
    @CurrentPermissions() permissions: Set<PermissionKey>,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(createWorkflowStatusSchema)) body: CreateWorkflowStatusInput,
    @Req() req: AuthenticatedRequest,
  ): Promise<WorkflowDetail> {
    return this.workflows.addStatus(auth, id, body, permissions, requestMeta(req));
  }

  @Patch('statuses/:statusId')
  @RequirePermissions('tickets.manage_fields')
  updateStatus(
    @CurrentAuth() auth: AuthContext,
    @CurrentPermissions() permissions: Set<PermissionKey>,
    @Param('id') id: string,
    @Param('statusId', uuid) statusId: string,
    @Body(new ZodValidationPipe(updateWorkflowStatusSchema)) body: UpdateWorkflowStatusInput,
    @Req() req: AuthenticatedRequest,
  ): Promise<WorkflowDetail> {
    return this.workflows.updateStatus(auth, id, statusId, body, permissions, requestMeta(req));
  }

  @Post('statuses/:statusId/delete')
  @RequirePermissions('tickets.manage_fields')
  deleteStatus(
    @CurrentAuth() auth: AuthContext,
    @CurrentPermissions() permissions: Set<PermissionKey>,
    @Param('id') id: string,
    @Param('statusId', uuid) statusId: string,
    @Body(new ZodValidationPipe(deleteWorkflowStatusSchema)) body: DeleteWorkflowStatusInput,
    @Req() req: AuthenticatedRequest,
  ): Promise<WorkflowDetail> {
    return this.workflows.deleteStatus(auth, id, statusId, body, permissions, requestMeta(req));
  }

  @Post('transitions')
  @RequirePermissions('tickets.manage_fields')
  addTransition(
    @CurrentAuth() auth: AuthContext,
    @CurrentPermissions() permissions: Set<PermissionKey>,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(createWorkflowTransitionSchema))
    body: CreateWorkflowTransitionInput,
    @Req() req: AuthenticatedRequest,
  ): Promise<WorkflowDetail> {
    return this.workflows.addTransition(auth, id, body, permissions, requestMeta(req));
  }

  @Delete('transitions/:transitionId')
  @RequirePermissions('tickets.manage_fields')
  deleteTransition(
    @CurrentAuth() auth: AuthContext,
    @CurrentPermissions() permissions: Set<PermissionKey>,
    @Param('id') id: string,
    @Param('transitionId', uuid) transitionId: string,
    @Req() req: AuthenticatedRequest,
  ): Promise<WorkflowDetail> {
    return this.workflows.deleteTransition(auth, id, transitionId, permissions, requestMeta(req));
  }
}
