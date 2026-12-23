import { Controller, Get, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { PermissionKey } from '@hey/shared-types';
import { myWorkQuerySchema, type MyWorkQuery } from '@hey/shared-validation';
import { CurrentAuth, type AuthContext } from '../auth/auth-context';
import { ZodValidationPipe } from '../common/validation/zod-validation.pipe';
import { CurrentPermissions } from '../permissions/current-permissions';
import { DashboardService } from './dashboard.service';

@ApiTags('dashboard')
@Controller()
export class DashboardController {
  constructor(private readonly dashboard: DashboardService) {}

  @Get('dashboard')
  summary(@CurrentAuth() auth: AuthContext, @CurrentPermissions() permissions: Set<PermissionKey>) {
    return this.dashboard.summary(auth, permissions);
  }

  @Get('my-work/home')
  myWorkHome(
    @CurrentAuth() auth: AuthContext,
    @CurrentPermissions() permissions: Set<PermissionKey>,
  ) {
    return this.dashboard.myWorkHome(auth, permissions);
  }

  @Get('my-work')
  myWork(
    @CurrentAuth() auth: AuthContext,
    @CurrentPermissions() permissions: Set<PermissionKey>,
    @Query(new ZodValidationPipe(myWorkQuerySchema)) query: MyWorkQuery,
  ) {
    return this.dashboard.myWork(auth, query, permissions);
  }
}
