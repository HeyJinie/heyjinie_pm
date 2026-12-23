import {
  Body,
  Controller,
  Get,
  Header,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { PermissionKey } from '@hey/shared-types';
import {
  approveWorklogSchema,
  createWorklogSchema,
  startTimerSchema,
  timesheetQuerySchema,
  updateWorklogSchema,
  type ApproveWorklogInput,
  type CreateWorklogInput,
  type StartTimerInput,
  type TimesheetQuery,
  type UpdateWorklogInput,
} from '@hey/shared-validation';
import type { Response } from 'express';
import { CurrentAuth, type AuthContext, type AuthenticatedRequest } from '../auth/auth-context';
import { RawResponse } from '../common/http/response-envelope.interceptor';
import { requestMeta } from '../common/http/request-context';
import { ZodValidationPipe } from '../common/validation/zod-validation.pipe';
import { CurrentPermissions } from '../permissions/current-permissions';
import { RequirePermissions } from '../permissions/permissions.guard';
import { TimeService } from './time.service';

@ApiTags('time')
@Controller()
export class TimeController {
  constructor(private readonly time: TimeService) {}

  @Get('tickets/:id/worklogs')
  @RequirePermissions('worklogs.read_self')
  list(
    @CurrentAuth() auth: AuthContext,
    @CurrentPermissions() permissions: Set<PermissionKey>,
    @Param('id') id: string,
  ) {
    return this.time.listForTicket(auth, id, permissions);
  }

  @Post('worklogs')
  @RequirePermissions('worklogs.create')
  create(
    @CurrentAuth() auth: AuthContext,
    @CurrentPermissions() permissions: Set<PermissionKey>,
    @Body(new ZodValidationPipe(createWorklogSchema)) body: CreateWorklogInput,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.time.create(auth, body, permissions, requestMeta(req));
  }

  @Patch('worklogs/:id')
  @RequirePermissions('worklogs.create')
  update(
    @CurrentAuth() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(updateWorklogSchema)) body: UpdateWorklogInput,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.time.update(auth, id, body, requestMeta(req));
  }

  @Post('worklogs/:id/approve')
  @RequirePermissions('worklogs.approve')
  approve(
    @CurrentAuth() auth: AuthContext,
    @CurrentPermissions() permissions: Set<PermissionKey>,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(approveWorklogSchema)) body: ApproveWorklogInput,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.time.approve(auth, id, body, permissions, requestMeta(req));
  }

  @Get('timers/current')
  @RequirePermissions('worklogs.create')
  current(@CurrentAuth() auth: AuthContext) {
    return this.time.currentTimer(auth);
  }

  @Post('timers/start')
  @RequirePermissions('worklogs.create')
  start(
    @CurrentAuth() auth: AuthContext,
    @CurrentPermissions() permissions: Set<PermissionKey>,
    @Body(new ZodValidationPipe(startTimerSchema)) body: StartTimerInput,
  ) {
    return this.time.startTimer(auth, body, permissions);
  }

  @Post('timers/stop')
  @RequirePermissions('worklogs.create')
  stop(@CurrentAuth() auth: AuthContext, @Req() req: AuthenticatedRequest) {
    return this.time.stopTimer(auth, requestMeta(req));
  }

  @Get('timesheets')
  @RequirePermissions('worklogs.read_self')
  timesheet(
    @CurrentAuth() auth: AuthContext,
    @CurrentPermissions() permissions: Set<PermissionKey>,
    @Query(new ZodValidationPipe(timesheetQuerySchema)) query: TimesheetQuery,
  ) {
    return this.time.timesheet(auth, query, permissions);
  }

  @Get('timesheets.csv')
  @RequirePermissions('worklogs.read_self')
  @RawResponse()
  @Header('Content-Type', 'text/csv')
  async csv(
    @CurrentAuth() auth: AuthContext,
    @CurrentPermissions() permissions: Set<PermissionKey>,
    @Query(new ZodValidationPipe(timesheetQuerySchema)) query: TimesheetQuery,
    @Res() res: Response,
  ) {
    const report = await this.time.timesheet(auth, query, permissions);
    res.setHeader('Content-Disposition', 'attachment; filename="timesheet.csv"');
    res.send(this.time.timesheetCsv(report));
  }
}
