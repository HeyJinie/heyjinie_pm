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
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { DepartmentItem } from '@hey/shared-types';
import {
  createDepartmentSchema,
  listDepartmentsQuerySchema,
  updateDepartmentSchema,
  type CreateDepartmentInput,
  type UpdateDepartmentInput,
} from '@hey/shared-validation';
import { CurrentAuth, type AuthContext, type AuthenticatedRequest } from '../auth/auth-context';
import { requestMeta } from '../common/http/request-context';
import { ZodValidationPipe } from '../common/validation/zod-validation.pipe';
import { RequirePermissions } from '../permissions/permissions.guard';
import { DepartmentsService } from './departments.service';

@ApiTags('departments')
@Controller('departments')
export class DepartmentsController {
  constructor(private readonly departments: DepartmentsService) {}

  @Get()
  @RequirePermissions('users.read')
  @ApiOperation({ summary: 'Departments with head and active member count' })
  list(
    @CurrentAuth() auth: AuthContext,
    @Query(new ZodValidationPipe(listDepartmentsQuerySchema)) query: { includeInactive: boolean },
  ): Promise<DepartmentItem[]> {
    return this.departments.list(auth, query.includeInactive);
  }

  @Post()
  @RequirePermissions('departments.manage')
  @ApiOperation({ summary: 'Create a department' })
  create(
    @CurrentAuth() auth: AuthContext,
    @Body(new ZodValidationPipe(createDepartmentSchema)) body: CreateDepartmentInput,
    @Req() req: AuthenticatedRequest,
  ): Promise<DepartmentItem> {
    return this.departments.create(auth, body, requestMeta(req));
  }

  @Patch(':id')
  @RequirePermissions('departments.manage')
  @ApiOperation({ summary: 'Edit, deactivate or reactivate a department' })
  update(
    @CurrentAuth() auth: AuthContext,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodValidationPipe(updateDepartmentSchema)) body: UpdateDepartmentInput,
    @Req() req: AuthenticatedRequest,
  ): Promise<DepartmentItem> {
    return this.departments.update(auth, id, body, requestMeta(req));
  }
}
