import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Req,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type {
  BulkEditResult,
  PermissionKey,
  SavedTicketFilterItem,
  TicketTemplateItem,
} from '@hey/shared-types';
import {
  bulkEditTicketsSchema,
  saveFilterSchema,
  saveTicketTemplateSchema,
  updateSavedFilterSchema,
  updateTicketTemplateSchema,
  type BulkEditTicketsInput,
  type SaveFilterInput,
  type SaveTicketTemplateInput,
  type UpdateSavedFilterInput,
  type UpdateTicketTemplateInput,
} from '@hey/shared-validation';
import { CurrentAuth, type AuthContext, type AuthenticatedRequest } from '../auth/auth-context';
import { requestMeta } from '../common/http/request-context';
import { ZodValidationPipe } from '../common/validation/zod-validation.pipe';
import { CurrentPermissions } from '../permissions/current-permissions';
import { RequirePermissions } from '../permissions/permissions.guard';
import { TicketToolsService } from './ticket-tools.service';

const uuid = new ParseUUIDPipe();

@ApiTags('tickets')
@Controller()
export class TicketToolsController {
  constructor(private readonly tools: TicketToolsService) {}

  // ----- Saved filters (P1-39) -----

  @Get('projects/:id/saved-filters')
  @RequirePermissions('tickets.read')
  @ApiOperation({ summary: 'Your saved ticket filters plus ones shared with the project' })
  listFilters(
    @CurrentAuth() auth: AuthContext,
    @CurrentPermissions() permissions: Set<PermissionKey>,
    @Param('id') id: string,
  ): Promise<SavedTicketFilterItem[]> {
    return this.tools.listFilters(auth, id, permissions);
  }

  @Post('projects/:id/saved-filters')
  @RequirePermissions('tickets.read')
  @ApiOperation({ summary: 'Save the current ticket-list filters' })
  createFilter(
    @CurrentAuth() auth: AuthContext,
    @CurrentPermissions() permissions: Set<PermissionKey>,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(saveFilterSchema)) body: SaveFilterInput,
  ): Promise<SavedTicketFilterItem> {
    return this.tools.createFilter(auth, id, body, permissions);
  }

  @Patch('saved-filters/:filterId')
  @ApiOperation({ summary: 'Rename, share or change one of your saved filters' })
  updateFilter(
    @CurrentAuth() auth: AuthContext,
    @Param('filterId', uuid) filterId: string,
    @Body(new ZodValidationPipe(updateSavedFilterSchema)) body: UpdateSavedFilterInput,
  ): Promise<SavedTicketFilterItem> {
    return this.tools.updateFilter(auth, filterId, body);
  }

  @Delete('saved-filters/:filterId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete one of your saved filters' })
  deleteFilter(
    @CurrentAuth() auth: AuthContext,
    @Param('filterId', uuid) filterId: string,
  ): Promise<void> {
    return this.tools.deleteFilter(auth, filterId);
  }

  // ----- Bulk edit (P1-39) -----

  @Post('projects/:id/tickets/bulk')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('tickets.update')
  @ApiOperation({ summary: 'Apply one change to up to 100 tickets; reports each ticket' })
  bulkEdit(
    @CurrentAuth() auth: AuthContext,
    @CurrentPermissions() permissions: Set<PermissionKey>,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(bulkEditTicketsSchema)) body: BulkEditTicketsInput,
    @Req() req: AuthenticatedRequest,
  ): Promise<BulkEditResult> {
    return this.tools.bulkEdit(auth, id, body, permissions, requestMeta(req));
  }

  // ----- Ticket templates (P1-41) -----

  @Get('projects/:id/ticket-templates')
  @RequirePermissions('tickets.read')
  @ApiOperation({ summary: 'Ticket templates for the project' })
  listTemplates(
    @CurrentAuth() auth: AuthContext,
    @CurrentPermissions() permissions: Set<PermissionKey>,
    @Param('id') id: string,
  ): Promise<TicketTemplateItem[]> {
    return this.tools.listTemplates(auth, id, permissions);
  }

  @Post('projects/:id/ticket-templates')
  @RequirePermissions('tickets.manage_fields')
  @ApiOperation({ summary: 'Create a ticket template' })
  createTemplate(
    @CurrentAuth() auth: AuthContext,
    @CurrentPermissions() permissions: Set<PermissionKey>,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(saveTicketTemplateSchema)) body: SaveTicketTemplateInput,
    @Req() req: AuthenticatedRequest,
  ): Promise<TicketTemplateItem> {
    return this.tools.createTemplate(auth, id, body, permissions, requestMeta(req));
  }

  @Patch('ticket-templates/:templateId')
  @RequirePermissions('tickets.manage_fields')
  @ApiOperation({ summary: 'Edit, activate or deactivate a ticket template' })
  updateTemplate(
    @CurrentAuth() auth: AuthContext,
    @CurrentPermissions() permissions: Set<PermissionKey>,
    @Param('templateId', uuid) templateId: string,
    @Body(new ZodValidationPipe(updateTicketTemplateSchema)) body: UpdateTicketTemplateInput,
    @Req() req: AuthenticatedRequest,
  ): Promise<TicketTemplateItem> {
    return this.tools.updateTemplate(auth, templateId, body, permissions, requestMeta(req));
  }

  @Delete('ticket-templates/:templateId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermissions('tickets.manage_fields')
  @ApiOperation({ summary: 'Delete a ticket template (tickets created from it are kept)' })
  deleteTemplate(
    @CurrentAuth() auth: AuthContext,
    @CurrentPermissions() permissions: Set<PermissionKey>,
    @Param('templateId', uuid) templateId: string,
    @Req() req: AuthenticatedRequest,
  ): Promise<void> {
    return this.tools.deleteTemplate(auth, templateId, permissions, requestMeta(req));
  }
}
