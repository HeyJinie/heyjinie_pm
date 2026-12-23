import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiTags } from '@nestjs/swagger';
import type { PermissionKey } from '@hey/shared-types';
import {
  addTicketLabelSchema,
  addTicketLinkSchema,
  addWatcherSchema,
  assignTicketSchema,
  createCommentSchema,
  createLabelSchema,
  createTicketSchema,
  listTicketsQuerySchema,
  transitionTicketSchema,
  updateTicketSchema,
  type AddTicketLabelInput,
  type AddTicketLinkInput,
  type AddWatcherInput,
  type AssignTicketInput,
  type CreateCommentInput,
  type CreateLabelInput,
  type CreateTicketInput,
  type ListTicketsQuery,
  type TransitionTicketInput,
  type UpdateTicketInput,
} from '@hey/shared-validation';
import { memoryStorage } from 'multer';
import { CurrentAuth, type AuthContext, type AuthenticatedRequest } from '../auth/auth-context';
import { requestMeta } from '../common/http/request-context';
import { ZodValidationPipe } from '../common/validation/zod-validation.pipe';
import { CurrentPermissions } from '../permissions/current-permissions';
import { RequirePermissions } from '../permissions/permissions.guard';
import { TicketsService } from './tickets.service';

const uuid = new ParseUUIDPipe();

@ApiTags('tickets')
@Controller()
export class TicketsController {
  constructor(private readonly tickets: TicketsService) {}

  @Get('projects/:id/tickets')
  @RequirePermissions('tickets.read')
  list(
    @CurrentAuth() auth: AuthContext,
    @CurrentPermissions() permissions: Set<PermissionKey>,
    @Param('id') id: string,
    @Query(new ZodValidationPipe(listTicketsQuerySchema)) query: ListTicketsQuery,
  ) {
    return this.tickets.list(auth, id, query, permissions);
  }

  @Post('projects/:id/tickets')
  @RequirePermissions('tickets.create')
  create(
    @CurrentAuth() auth: AuthContext,
    @CurrentPermissions() permissions: Set<PermissionKey>,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(createTicketSchema)) body: CreateTicketInput,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.tickets.create(auth, id, body, permissions, requestMeta(req));
  }

  @Get('projects/:id/labels')
  @RequirePermissions('tickets.read')
  labels(
    @CurrentAuth() auth: AuthContext,
    @CurrentPermissions() permissions: Set<PermissionKey>,
    @Param('id') id: string,
  ) {
    return this.tickets.labels(auth, id, permissions);
  }

  @Post('projects/:id/labels')
  @RequirePermissions('tickets.manage_fields')
  createLabel(
    @CurrentAuth() auth: AuthContext,
    @CurrentPermissions() permissions: Set<PermissionKey>,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(createLabelSchema)) body: CreateLabelInput,
  ) {
    return this.tickets.createLabel(auth, id, body, permissions);
  }

  @Get('tickets/:id')
  @RequirePermissions('tickets.read')
  get(
    @CurrentAuth() auth: AuthContext,
    @CurrentPermissions() permissions: Set<PermissionKey>,
    @Param('id') id: string,
  ) {
    return this.tickets.get(auth, id, permissions);
  }

  @Patch('tickets/:id')
  @RequirePermissions('tickets.update')
  update(
    @CurrentAuth() auth: AuthContext,
    @CurrentPermissions() permissions: Set<PermissionKey>,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateTicketSchema)) body: UpdateTicketInput,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.tickets.update(auth, id, body, permissions, requestMeta(req));
  }

  @Post('tickets/:id/assign')
  @RequirePermissions('tickets.assign')
  assign(
    @CurrentAuth() auth: AuthContext,
    @CurrentPermissions() permissions: Set<PermissionKey>,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(assignTicketSchema)) body: AssignTicketInput,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.tickets.assign(auth, id, body, permissions, requestMeta(req));
  }

  @Post('tickets/:id/transition')
  @RequirePermissions('tickets.transition')
  transition(
    @CurrentAuth() auth: AuthContext,
    @CurrentPermissions() permissions: Set<PermissionKey>,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(transitionTicketSchema)) body: TransitionTicketInput,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.tickets.transition(auth, id, body, permissions, requestMeta(req));
  }

  @Delete('tickets/:id')
  @HttpCode(204)
  @RequirePermissions('tickets.delete')
  remove(
    @CurrentAuth() auth: AuthContext,
    @CurrentPermissions() permissions: Set<PermissionKey>,
    @Param('id') id: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.tickets.remove(auth, id, permissions, requestMeta(req));
  }

  @Get('tickets/:id/comments')
  @RequirePermissions('tickets.read')
  comments(
    @CurrentAuth() auth: AuthContext,
    @CurrentPermissions() permissions: Set<PermissionKey>,
    @Param('id') id: string,
  ) {
    return this.tickets.comments(auth, id, permissions);
  }

  @Post('tickets/:id/comments')
  @RequirePermissions('tickets.update')
  addComment(
    @CurrentAuth() auth: AuthContext,
    @CurrentPermissions() permissions: Set<PermissionKey>,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(createCommentSchema)) body: CreateCommentInput,
  ) {
    return this.tickets.addComment(auth, id, body, permissions);
  }

  @Get('tickets/:id/activity')
  @RequirePermissions('tickets.read')
  activity(
    @CurrentAuth() auth: AuthContext,
    @CurrentPermissions() permissions: Set<PermissionKey>,
    @Param('id') id: string,
  ) {
    return this.tickets.activity(auth, id, permissions);
  }

  @Get('tickets/:id/history')
  @RequirePermissions('tickets.read')
  history(
    @CurrentAuth() auth: AuthContext,
    @CurrentPermissions() permissions: Set<PermissionKey>,
    @Param('id') id: string,
  ) {
    return this.tickets.history(auth, id, permissions);
  }

  @Post('tickets/:id/labels')
  @RequirePermissions('tickets.update')
  addLabel(
    @CurrentAuth() auth: AuthContext,
    @CurrentPermissions() permissions: Set<PermissionKey>,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(addTicketLabelSchema)) body: AddTicketLabelInput,
  ) {
    return this.tickets.addLabel(auth, id, body, permissions);
  }

  @Post('tickets/:id/watchers')
  @RequirePermissions('tickets.read')
  addWatcher(
    @CurrentAuth() auth: AuthContext,
    @CurrentPermissions() permissions: Set<PermissionKey>,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(addWatcherSchema)) body: AddWatcherInput,
  ) {
    return this.tickets.addWatcher(auth, id, body, permissions);
  }

  @Delete('tickets/:id/watchers/:userId')
  @RequirePermissions('tickets.read')
  removeWatcher(
    @CurrentAuth() auth: AuthContext,
    @CurrentPermissions() permissions: Set<PermissionKey>,
    @Param('id') id: string,
    @Param('userId', uuid) userId: string,
  ) {
    return this.tickets.removeWatcher(auth, id, userId, permissions);
  }

  @Post('tickets/:id/links')
  @RequirePermissions('tickets.update')
  addLink(
    @CurrentAuth() auth: AuthContext,
    @CurrentPermissions() permissions: Set<PermissionKey>,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(addTicketLinkSchema)) body: AddTicketLinkInput,
  ) {
    return this.tickets.addLink(auth, id, body, permissions);
  }

  @Get('tickets/:id/attachments')
  @RequirePermissions('tickets.read')
  attachments(
    @CurrentAuth() auth: AuthContext,
    @CurrentPermissions() permissions: Set<PermissionKey>,
    @Param('id') id: string,
  ) {
    return this.tickets.attachments(auth, id, permissions);
  }

  @Post('tickets/:id/attachments')
  @RequirePermissions('tickets.update')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: 10 * 1024 * 1024 },
    }),
  )
  upload(
    @CurrentAuth() auth: AuthContext,
    @CurrentPermissions() permissions: Set<PermissionKey>,
    @Param('id') id: string,
    @UploadedFile() file: Express.Multer.File,
  ) {
    return this.tickets.addAttachment(auth, id, file, permissions);
  }

  @Get('tickets/:id/attachments/:attachmentId')
  @RequirePermissions('tickets.read')
  download(
    @CurrentAuth() auth: AuthContext,
    @CurrentPermissions() permissions: Set<PermissionKey>,
    @Param('id') id: string,
    @Param('attachmentId', uuid) attachmentId: string,
  ) {
    return this.tickets.download(auth, id, attachmentId, permissions);
  }
}
