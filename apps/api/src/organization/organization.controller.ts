import { Body, Controller, Get, Patch, Req } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { OrganizationSettings } from '@hey/shared-types';
import { updateOrganizationSchema, type UpdateOrganizationInput } from '@hey/shared-validation';
import { AuditService } from '../audit/audit.service';
import { CurrentAuth, type AuthContext, type AuthenticatedRequest } from '../auth/auth-context';
import { AppException } from '../common/http/app-exception';
import { requestMeta } from '../common/http/request-context';
import { ZodValidationPipe } from '../common/validation/zod-validation.pipe';
import { RequirePermissions } from '../permissions/permissions.guard';
import { PrismaService } from '../prisma/prisma.service';

const select = {
  id: true,
  name: true,
  slug: true,
  logoUrl: true,
  timezone: true,
  locale: true,
  workingDays: true,
  workDayStart: true,
  workDayEnd: true,
  dateFormat: true,
} as const;

/** Small enough that a separate service would add nothing. */
@ApiTags('organization')
@Controller('organization')
export class OrganizationController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  @ApiOperation({ summary: "The caller's organization settings" })
  async get(@CurrentAuth() auth: AuthContext): Promise<OrganizationSettings> {
    return this.prisma.organization.findUniqueOrThrow({
      where: { id: auth.organizationId },
      select,
    });
  }

  @Patch()
  @RequirePermissions('organization.manage')
  @ApiOperation({ summary: 'Edit organization settings' })
  async update(
    @CurrentAuth() auth: AuthContext,
    @Body(new ZodValidationPipe(updateOrganizationSchema)) body: UpdateOrganizationInput,
    @Req() req: AuthenticatedRequest,
  ): Promise<OrganizationSettings> {
    const current = await this.prisma.organization.findUniqueOrThrow({
      where: { id: auth.organizationId },
      select: { workDayStart: true, workDayEnd: true },
    });
    const start = body.workDayStart ?? current.workDayStart;
    const end = body.workDayEnd ?? current.workDayEnd;
    if (end <= start) {
      throw AppException.validation([
        { path: 'workDayEnd', message: 'End time must be after start time' },
      ]);
    }
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.organization.update({
        where: { id: auth.organizationId },
        data: body,
        select,
      });
      await this.audit.record(
        {
          organizationId: auth.organizationId,
          actorUserId: auth.userId,
          action: 'organization.updated',
          resourceType: 'organization',
          resourceId: auth.organizationId,
          meta: requestMeta(req),
          metadata: { fields: Object.keys(body) },
        },
        tx,
      );
      return updated;
    });
  }
}
