import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type { AuditLogItem } from '@hey/shared-types';
import { toSkipTake, type ListAuditLogsQuery } from '@hey/shared-validation';
import type { AuthContext } from '../auth/auth-context';
import { Paginated } from '../common/http/paginated';
import { PrismaService } from '../prisma/prisma.service';
import { toUserRef, userRefSelect } from '../users/users.mapper';

@Injectable()
export class AuditQueryService {
  constructor(private readonly prisma: PrismaService) {}

  async list(auth: AuthContext, query: ListAuditLogsQuery): Promise<Paginated<AuditLogItem>> {
    const where: Prisma.AuditLogWhereInput = {
      organizationId: auth.organizationId,
      ...(query.action ? { action: { contains: query.action, mode: 'insensitive' } } : {}),
      ...(query.resourceType ? { resourceType: query.resourceType } : {}),
      ...(query.actorUserId ? { actorUserId: query.actorUserId } : {}),
      ...(query.q
        ? {
            OR: [
              { action: { contains: query.q, mode: 'insensitive' } },
              { resourceType: { contains: query.q, mode: 'insensitive' } },
              { resourceId: { contains: query.q, mode: 'insensitive' } },
              { requestId: { contains: query.q, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    const [rows, totalItems] = await this.prisma.$transaction([
      this.prisma.auditLog.findMany({
        where,
        orderBy: [{ createdAt: query.sort.direction }, { id: 'asc' }],
        ...toSkipTake(query),
      }),
      this.prisma.auditLog.count({ where }),
    ]);
    const actorIds = [...new Set(rows.map((row) => row.actorUserId).filter(Boolean))] as string[];
    const actors = actorIds.length
      ? await this.prisma.user.findMany({
          where: { organizationId: auth.organizationId, id: { in: actorIds } },
          select: userRefSelect,
        })
      : [];
    const actorById = new Map(actors.map((actor) => [actor.id, toUserRef(actor)]));
    return new Paginated(
      rows.map((row) => ({
        id: row.id,
        action: row.action,
        resourceType: row.resourceType,
        resourceId: row.resourceId,
        actor: row.actorUserId ? (actorById.get(row.actorUserId) ?? null) : null,
        requestId: row.requestId,
        ipAddress: row.ipAddress,
        metadata: (row.metadata ?? {}) as Record<string, unknown>,
        createdAt: row.createdAt.toISOString(),
      })),
      { ...query, totalItems },
    );
  }
}
