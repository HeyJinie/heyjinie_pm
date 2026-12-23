import {
  Body,
  Controller,
  Delete,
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
  addSprintTicketsSchema,
  completeSprintSchema,
  createSprintSchema,
  listBacklogQuerySchema,
  listBoardQuerySchema,
  listSprintsQuerySchema,
  moveBacklogTicketsSchema,
  reorderBacklogSchema,
  reorderSprintTicketsSchema,
  updateSprintSchema,
  type AddSprintTicketsInput,
  type CompleteSprintInput,
  type CreateSprintInput,
  type ListBacklogQuery,
  type ListBoardQuery,
  type ListSprintsQuery,
  type MoveBacklogTicketsInput,
  type ReorderBacklogInput,
  type ReorderSprintTicketsInput,
  type UpdateSprintInput,
} from '@hey/shared-validation';
import { CurrentAuth, type AuthContext, type AuthenticatedRequest } from '../auth/auth-context';
import { requestMeta } from '../common/http/request-context';
import { ZodValidationPipe } from '../common/validation/zod-validation.pipe';
import { CurrentPermissions } from '../permissions/current-permissions';
import { RequirePermissions } from '../permissions/permissions.guard';
import { ScrumService } from './scrum.service';

const uuid = new ParseUUIDPipe();

@ApiTags('scrum')
@Controller()
export class ScrumController {
  constructor(private readonly scrum: ScrumService) {}

  @Get('backlog')
  @RequirePermissions('tickets.read')
  overview(
    @CurrentAuth() auth: AuthContext,
    @CurrentPermissions() permissions: Set<PermissionKey>,
  ) {
    return this.scrum.overview(auth, permissions);
  }

  @Get('sprints')
  @RequirePermissions('tickets.read')
  visibleSprints(
    @CurrentAuth() auth: AuthContext,
    @CurrentPermissions() permissions: Set<PermissionKey>,
    @Query(new ZodValidationPipe(listSprintsQuerySchema)) query: ListSprintsQuery,
  ) {
    return this.scrum.listVisibleSprints(auth, query, permissions);
  }

  @Get('projects/:id/board')
  @RequirePermissions('tickets.read')
  board(
    @CurrentAuth() auth: AuthContext,
    @CurrentPermissions() permissions: Set<PermissionKey>,
    @Param('id') id: string,
    @Query(new ZodValidationPipe(listBoardQuerySchema)) query: ListBoardQuery,
  ) {
    return this.scrum.board(auth, id, query, permissions);
  }

  @Get('projects/:id/backlog')
  @RequirePermissions('tickets.read')
  backlog(
    @CurrentAuth() auth: AuthContext,
    @CurrentPermissions() permissions: Set<PermissionKey>,
    @Param('id') id: string,
    @Query(new ZodValidationPipe(listBacklogQuerySchema)) query: ListBacklogQuery,
  ) {
    return this.scrum.backlog(auth, id, query, permissions);
  }

  @Post('projects/:id/backlog/reorder')
  @RequirePermissions('sprints.manage')
  reorderBacklog(
    @CurrentAuth() auth: AuthContext,
    @CurrentPermissions() permissions: Set<PermissionKey>,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(reorderBacklogSchema)) body: ReorderBacklogInput,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.scrum.reorderBacklog(auth, id, body, permissions, requestMeta(req));
  }

  @Post('projects/:id/backlog/move')
  @RequirePermissions('sprints.manage')
  moveToSprint(
    @CurrentAuth() auth: AuthContext,
    @CurrentPermissions() permissions: Set<PermissionKey>,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(moveBacklogTicketsSchema)) body: MoveBacklogTicketsInput,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.scrum.moveToSprint(auth, id, body, permissions, requestMeta(req));
  }

  @Get('projects/:id/sprints')
  @RequirePermissions('tickets.read')
  listSprints(
    @CurrentAuth() auth: AuthContext,
    @CurrentPermissions() permissions: Set<PermissionKey>,
    @Param('id') id: string,
    @Query(new ZodValidationPipe(listSprintsQuerySchema)) query: ListSprintsQuery,
  ) {
    return this.scrum.listSprints(auth, id, query, permissions);
  }

  @Post('projects/:id/sprints')
  @RequirePermissions('sprints.manage')
  createSprint(
    @CurrentAuth() auth: AuthContext,
    @CurrentPermissions() permissions: Set<PermissionKey>,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(createSprintSchema)) body: CreateSprintInput,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.scrum.createSprint(auth, id, body, permissions, requestMeta(req));
  }

  @Get('sprints/:id/report')
  @RequirePermissions('tickets.read')
  sprintReport(
    @CurrentAuth() auth: AuthContext,
    @CurrentPermissions() permissions: Set<PermissionKey>,
    @Param('id', uuid) id: string,
  ) {
    return this.scrum.sprintReport(auth, id, permissions);
  }

  @Get('sprints/:id')
  @RequirePermissions('tickets.read')
  getSprint(
    @CurrentAuth() auth: AuthContext,
    @CurrentPermissions() permissions: Set<PermissionKey>,
    @Param('id', uuid) id: string,
  ) {
    return this.scrum.getSprint(auth, id, permissions);
  }

  @Patch('sprints/:id')
  @RequirePermissions('sprints.manage')
  updateSprint(
    @CurrentAuth() auth: AuthContext,
    @CurrentPermissions() permissions: Set<PermissionKey>,
    @Param('id', uuid) id: string,
    @Body(new ZodValidationPipe(updateSprintSchema)) body: UpdateSprintInput,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.scrum.updateSprint(auth, id, body, permissions, requestMeta(req));
  }

  @Post('sprints/:id/start')
  @RequirePermissions('sprints.manage')
  startSprint(
    @CurrentAuth() auth: AuthContext,
    @CurrentPermissions() permissions: Set<PermissionKey>,
    @Param('id', uuid) id: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.scrum.startSprint(auth, id, permissions, requestMeta(req));
  }

  @Post('sprints/:id/complete')
  @RequirePermissions('sprints.manage')
  completeSprint(
    @CurrentAuth() auth: AuthContext,
    @CurrentPermissions() permissions: Set<PermissionKey>,
    @Param('id', uuid) id: string,
    @Body(new ZodValidationPipe(completeSprintSchema)) body: CompleteSprintInput,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.scrum.completeSprint(auth, id, body, permissions, requestMeta(req));
  }

  @Post('sprints/:id/tickets')
  @RequirePermissions('sprints.manage')
  addTickets(
    @CurrentAuth() auth: AuthContext,
    @CurrentPermissions() permissions: Set<PermissionKey>,
    @Param('id', uuid) id: string,
    @Body(new ZodValidationPipe(addSprintTicketsSchema)) body: AddSprintTicketsInput,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.scrum.addTickets(auth, id, body, permissions, requestMeta(req));
  }

  @Delete('sprints/:id/tickets/:ticketId')
  @RequirePermissions('sprints.manage')
  removeTicket(
    @CurrentAuth() auth: AuthContext,
    @CurrentPermissions() permissions: Set<PermissionKey>,
    @Param('id', uuid) id: string,
    @Param('ticketId', uuid) ticketId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.scrum.removeTicket(auth, id, ticketId, permissions, requestMeta(req));
  }

  @Post('sprints/:id/reorder')
  @RequirePermissions('sprints.manage')
  reorderSprint(
    @CurrentAuth() auth: AuthContext,
    @CurrentPermissions() permissions: Set<PermissionKey>,
    @Param('id', uuid) id: string,
    @Body(new ZodValidationPipe(reorderSprintTicketsSchema)) body: ReorderSprintTicketsInput,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.scrum.reorderSprint(auth, id, body, permissions, requestMeta(req));
  }
}
