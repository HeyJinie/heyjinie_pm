import { Controller, Get, Param, ParseUUIDPipe, Query, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { PermissionKey } from '@hey/shared-types';
import { reportExportQuerySchema, type ReportExportQuery } from '@hey/shared-validation';
import type { Response } from 'express';
import { CurrentAuth, type AuthContext } from '../auth/auth-context';
import { RawResponse } from '../common/http/response-envelope.interceptor';
import { ZodValidationPipe } from '../common/validation/zod-validation.pipe';
import { CurrentPermissions } from '../permissions/current-permissions';
import { RequirePermissions } from '../permissions/permissions.guard';
import { ReportsService } from './reports.service';

@ApiTags('reports')
@Controller('reports')
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Get('organization')
  organization(
    @CurrentAuth() auth: AuthContext,
    @CurrentPermissions() permissions: Set<PermissionKey>,
  ) {
    return this.reports.organization(auth, permissions);
  }

  @Get('sprints')
  @RequirePermissions('reports.read_organization')
  sprints(@CurrentAuth() auth: AuthContext, @CurrentPermissions() permissions: Set<PermissionKey>) {
    return this.reports.sprintOverview(auth, permissions);
  }

  @Get('projects/:id')
  project(
    @CurrentAuth() auth: AuthContext,
    @CurrentPermissions() permissions: Set<PermissionKey>,
    @Param('id') id: string,
  ) {
    return this.reports.project(auth, id, permissions);
  }

  @Get('teams/:id')
  team(
    @CurrentAuth() auth: AuthContext,
    @CurrentPermissions() permissions: Set<PermissionKey>,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.reports.team(auth, id, permissions);
  }

  @Get('employees/:id')
  employee(
    @CurrentAuth() auth: AuthContext,
    @CurrentPermissions() permissions: Set<PermissionKey>,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.reports.employee(auth, id, permissions);
  }

  @Get('export')
  @RawResponse()
  async export(
    @CurrentAuth() auth: AuthContext,
    @CurrentPermissions() permissions: Set<PermissionKey>,
    @Query(new ZodValidationPipe(reportExportQuerySchema)) query: ReportExportQuery,
    @Res() res: Response,
  ) {
    const report = query.projectId
      ? await this.reports.project(auth, query.projectId, permissions)
      : await this.reports.organization(auth, permissions);
    if (query.format === 'pdf') {
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', 'attachment; filename="report.pdf"');
      res.send(this.reports.toPdf('Heyjinie report', this.reports.toCsv(report)));
      return;
    }
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename="report.csv"');
    res.send(this.reports.toCsv(report));
  }
}
