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
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type {
  PermissionKey,
  ProjectActivityItem,
  ProjectDetail,
  ProjectListItem,
} from '@hey/shared-types';
import {
  addProjectMemberSchema,
  addProjectTeamSchema,
  createComponentSchema,
  createMilestoneSchema,
  createProjectSchema,
  listProjectsQuerySchema,
  updateComponentSchema,
  updateMilestoneSchema,
  updateProjectMemberSchema,
  updateProjectSchema,
  type AddProjectMemberInput,
  type AddProjectTeamInput,
  type CreateComponentInput,
  type CreateMilestoneInput,
  type CreateProjectInput,
  type ListProjectsQuery,
  type UpdateComponentInput,
  type UpdateMilestoneInput,
  type UpdateProjectInput,
  type UpdateProjectMemberInput,
} from '@hey/shared-validation';
import { CurrentAuth, type AuthContext, type AuthenticatedRequest } from '../auth/auth-context';
import type { Paginated } from '../common/http/paginated';
import { requestMeta } from '../common/http/request-context';
import { ZodValidationPipe } from '../common/validation/zod-validation.pipe';
import { CurrentPermissions } from '../permissions/current-permissions';
import { RequirePermissions } from '../permissions/permissions.guard';
import { ProjectsService } from './projects.service';

const uuid = new ParseUUIDPipe();

@ApiTags('projects')
@Controller('projects')
export class ProjectsController {
  constructor(private readonly projects: ProjectsService) {}

  @Get()
  @RequirePermissions('projects.read')
  @ApiOperation({ summary: 'Projects the caller can see' })
  list(
    @CurrentAuth() auth: AuthContext,
    @CurrentPermissions() permissions: Set<PermissionKey>,
    @Query(new ZodValidationPipe(listProjectsQuerySchema)) query: ListProjectsQuery,
  ): Promise<Paginated<ProjectListItem>> {
    return this.projects.list(auth, query, permissions);
  }

  @Post()
  @RequirePermissions('projects.create')
  @ApiOperation({ summary: 'Create a project' })
  create(
    @CurrentAuth() auth: AuthContext,
    @CurrentPermissions() permissions: Set<PermissionKey>,
    @Body(new ZodValidationPipe(createProjectSchema)) body: CreateProjectInput,
    @Req() req: AuthenticatedRequest,
  ): Promise<ProjectDetail> {
    return this.projects.create(auth, body, permissions, requestMeta(req));
  }

  @Get(':id')
  @RequirePermissions('projects.read')
  @ApiOperation({ summary: 'Project detail by UUID or key' })
  get(
    @CurrentAuth() auth: AuthContext,
    @CurrentPermissions() permissions: Set<PermissionKey>,
    @Param('id') id: string,
  ): Promise<ProjectDetail> {
    return this.projects.get(auth, id, permissions);
  }

  @Patch(':id')
  @RequirePermissions('projects.update')
  update(
    @CurrentAuth() auth: AuthContext,
    @CurrentPermissions() permissions: Set<PermissionKey>,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateProjectSchema)) body: UpdateProjectInput,
    @Req() req: AuthenticatedRequest,
  ): Promise<ProjectDetail> {
    return this.projects.update(auth, id, body, permissions, requestMeta(req));
  }

  @Post(':id/archive')
  @RequirePermissions('projects.archive')
  archive(
    @CurrentAuth() auth: AuthContext,
    @CurrentPermissions() permissions: Set<PermissionKey>,
    @Param('id') id: string,
    @Req() req: AuthenticatedRequest,
  ): Promise<ProjectDetail> {
    return this.projects.archive(auth, id, permissions, requestMeta(req));
  }

  @Post(':id/restore')
  @RequirePermissions('projects.archive')
  restore(
    @CurrentAuth() auth: AuthContext,
    @CurrentPermissions() permissions: Set<PermissionKey>,
    @Param('id') id: string,
    @Req() req: AuthenticatedRequest,
  ): Promise<ProjectDetail> {
    return this.projects.restore(auth, id, permissions, requestMeta(req));
  }

  @Get(':id/activity')
  @RequirePermissions('projects.read')
  activity(
    @CurrentAuth() auth: AuthContext,
    @CurrentPermissions() permissions: Set<PermissionKey>,
    @Param('id') id: string,
  ): Promise<ProjectActivityItem[]> {
    return this.projects.activity(auth, id, permissions);
  }

  @Post(':id/members')
  @RequirePermissions('projects.manage_members')
  addMember(
    @CurrentAuth() auth: AuthContext,
    @CurrentPermissions() permissions: Set<PermissionKey>,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(addProjectMemberSchema)) body: AddProjectMemberInput,
    @Req() req: AuthenticatedRequest,
  ): Promise<ProjectDetail> {
    return this.projects.addMember(auth, id, body, permissions, requestMeta(req));
  }

  @Patch(':id/members/:userId')
  @RequirePermissions('projects.manage_members')
  updateMember(
    @CurrentAuth() auth: AuthContext,
    @CurrentPermissions() permissions: Set<PermissionKey>,
    @Param('id') id: string,
    @Param('userId', uuid) userId: string,
    @Body(new ZodValidationPipe(updateProjectMemberSchema)) body: UpdateProjectMemberInput,
    @Req() req: AuthenticatedRequest,
  ): Promise<ProjectDetail> {
    return this.projects.updateMember(auth, id, userId, body, permissions, requestMeta(req));
  }

  @Delete(':id/members/:userId')
  @RequirePermissions('projects.manage_members')
  removeMember(
    @CurrentAuth() auth: AuthContext,
    @CurrentPermissions() permissions: Set<PermissionKey>,
    @Param('id') id: string,
    @Param('userId', uuid) userId: string,
    @Req() req: AuthenticatedRequest,
  ): Promise<ProjectDetail> {
    return this.projects.removeMember(auth, id, userId, permissions, requestMeta(req));
  }

  @Post(':id/teams')
  @RequirePermissions('projects.update')
  addTeam(
    @CurrentAuth() auth: AuthContext,
    @CurrentPermissions() permissions: Set<PermissionKey>,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(addProjectTeamSchema)) body: AddProjectTeamInput,
    @Req() req: AuthenticatedRequest,
  ): Promise<ProjectDetail> {
    return this.projects.addTeam(auth, id, body, permissions, requestMeta(req));
  }

  @Delete(':id/teams/:teamId')
  @RequirePermissions('projects.update')
  removeTeam(
    @CurrentAuth() auth: AuthContext,
    @CurrentPermissions() permissions: Set<PermissionKey>,
    @Param('id') id: string,
    @Param('teamId', uuid) teamId: string,
    @Req() req: AuthenticatedRequest,
  ): Promise<ProjectDetail> {
    return this.projects.removeTeam(auth, id, teamId, permissions, requestMeta(req));
  }

  @Post(':id/components')
  @RequirePermissions('projects.update')
  createComponent(
    @CurrentAuth() auth: AuthContext,
    @CurrentPermissions() permissions: Set<PermissionKey>,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(createComponentSchema)) body: CreateComponentInput,
    @Req() req: AuthenticatedRequest,
  ): Promise<ProjectDetail> {
    return this.projects.createComponent(auth, id, body, permissions, requestMeta(req));
  }

  @Patch(':id/components/:componentId')
  @RequirePermissions('projects.update')
  updateComponent(
    @CurrentAuth() auth: AuthContext,
    @CurrentPermissions() permissions: Set<PermissionKey>,
    @Param('id') id: string,
    @Param('componentId', uuid) componentId: string,
    @Body(new ZodValidationPipe(updateComponentSchema)) body: UpdateComponentInput,
    @Req() req: AuthenticatedRequest,
  ): Promise<ProjectDetail> {
    return this.projects.updateComponent(
      auth,
      id,
      componentId,
      body,
      permissions,
      requestMeta(req),
    );
  }

  @Post(':id/milestones')
  @RequirePermissions('projects.update')
  createMilestone(
    @CurrentAuth() auth: AuthContext,
    @CurrentPermissions() permissions: Set<PermissionKey>,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(createMilestoneSchema)) body: CreateMilestoneInput,
    @Req() req: AuthenticatedRequest,
  ): Promise<ProjectDetail> {
    return this.projects.createMilestone(auth, id, body, permissions, requestMeta(req));
  }

  @Patch(':id/milestones/:milestoneId')
  @RequirePermissions('projects.update')
  updateMilestone(
    @CurrentAuth() auth: AuthContext,
    @CurrentPermissions() permissions: Set<PermissionKey>,
    @Param('id') id: string,
    @Param('milestoneId', uuid) milestoneId: string,
    @Body(new ZodValidationPipe(updateMilestoneSchema)) body: UpdateMilestoneInput,
    @Req() req: AuthenticatedRequest,
  ): Promise<ProjectDetail> {
    return this.projects.updateMilestone(
      auth,
      id,
      milestoneId,
      body,
      permissions,
      requestMeta(req),
    );
  }
}
