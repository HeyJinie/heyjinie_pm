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
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { TeamDetail, TeamListItem } from '@hey/shared-types';
import {
  addTeamMemberSchema,
  createTeamSchema,
  updateTeamSchema,
  type AddTeamMemberInput,
  type CreateTeamInput,
  type UpdateTeamInput,
} from '@hey/shared-validation';
import { CurrentAuth, type AuthContext, type AuthenticatedRequest } from '../auth/auth-context';
import { requestMeta } from '../common/http/request-context';
import { ZodValidationPipe } from '../common/validation/zod-validation.pipe';
import { RequirePermissions } from '../permissions/permissions.guard';
import { TeamsService } from './teams.service';

const uuid = new ParseUUIDPipe();

@ApiTags('teams')
@Controller('teams')
export class TeamsController {
  constructor(private readonly teams: TeamsService) {}

  @Get()
  @RequirePermissions('teams.read')
  @ApiOperation({ summary: 'Teams with lead, capacity and member count' })
  list(@CurrentAuth() auth: AuthContext): Promise<TeamListItem[]> {
    return this.teams.list(auth);
  }

  @Post()
  @RequirePermissions('teams.manage')
  @ApiOperation({ summary: 'Create a team' })
  create(
    @CurrentAuth() auth: AuthContext,
    @Body(new ZodValidationPipe(createTeamSchema)) body: CreateTeamInput,
    @Req() req: AuthenticatedRequest,
  ): Promise<TeamDetail> {
    return this.teams.create(auth, body, requestMeta(req));
  }

  @Get(':id')
  @RequirePermissions('teams.read')
  @ApiOperation({ summary: 'Team with members' })
  get(@CurrentAuth() auth: AuthContext, @Param('id', uuid) id: string): Promise<TeamDetail> {
    return this.teams.get(auth, id);
  }

  @Patch(':id')
  @RequirePermissions('teams.manage')
  @ApiOperation({ summary: 'Edit a team, its lead or capacity' })
  update(
    @CurrentAuth() auth: AuthContext,
    @Param('id', uuid) id: string,
    @Body(new ZodValidationPipe(updateTeamSchema)) body: UpdateTeamInput,
    @Req() req: AuthenticatedRequest,
  ): Promise<TeamDetail> {
    return this.teams.update(auth, id, body, requestMeta(req));
  }

  @Post(':id/members')
  @RequirePermissions('teams.manage')
  @ApiOperation({ summary: 'Add a member (people may belong to several teams)' })
  addMember(
    @CurrentAuth() auth: AuthContext,
    @Param('id', uuid) id: string,
    @Body(new ZodValidationPipe(addTeamMemberSchema)) body: AddTeamMemberInput,
    @Req() req: AuthenticatedRequest,
  ): Promise<TeamDetail> {
    return this.teams.addMember(auth, id, body, requestMeta(req));
  }

  @Delete(':id/members/:userId')
  @RequirePermissions('teams.manage')
  @ApiOperation({ summary: 'Remove a member' })
  removeMember(
    @CurrentAuth() auth: AuthContext,
    @Param('id', uuid) id: string,
    @Param('userId', uuid) userId: string,
    @Req() req: AuthenticatedRequest,
  ): Promise<TeamDetail> {
    return this.teams.removeMember(auth, id, userId, requestMeta(req));
  }
}
