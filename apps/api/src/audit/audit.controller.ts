import { Controller, Get, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { listAuditLogsQuerySchema, type ListAuditLogsQuery } from '@hey/shared-validation';
import { CurrentAuth, type AuthContext } from '../auth/auth-context';
import { ZodValidationPipe } from '../common/validation/zod-validation.pipe';
import { RequirePermissions } from '../permissions/permissions.guard';
import { AuditQueryService } from './audit-query.service';

@ApiTags('audit')
@Controller('audit-logs')
export class AuditController {
  constructor(private readonly audit: AuditQueryService) {}

  @Get()
  @RequirePermissions('audit.read')
  list(
    @CurrentAuth() auth: AuthContext,
    @Query(new ZodValidationPipe(listAuditLogsQuerySchema)) query: ListAuditLogsQuery,
  ) {
    return this.audit.list(auth, query);
  }
}
