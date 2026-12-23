import { Injectable, Logger } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type { RequestMeta } from '../common/http/request-context';
import { PrismaService } from '../prisma/prisma.service';

export interface AuditEntry {
  organizationId: string;
  actorUserId: string | null;
  /** Dotted verb, e.g. "auth.login.succeeded", "user.deactivated". */
  action: string;
  resourceType: string;
  resourceId?: string | null;
  meta?: Partial<RequestMeta>;
  /** Must never include passwords, tokens or secrets (PRD 9.3). */
  metadata?: Prisma.InputJsonObject;
}

const FORBIDDEN_KEYS = /pass(word)?|token|secret|hash|cookie|authorization/i;

/**
 * Append-only audit log (ADR 010). Pass a transaction client to write the
 * entry atomically with the change it describes.
 */
@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(private readonly prisma: PrismaService) {}

  async record(entry: AuditEntry, tx: Prisma.TransactionClient = this.prisma): Promise<void> {
    await tx.auditLog.create({
      data: {
        organizationId: entry.organizationId,
        actorUserId: entry.actorUserId,
        action: entry.action,
        resourceType: entry.resourceType,
        resourceId: entry.resourceId ?? null,
        requestId: entry.meta?.requestId ?? null,
        ipAddress: entry.meta?.ipAddress ?? null,
        userAgent: entry.meta?.userAgent ?? null,
        metadata: redact(entry.metadata ?? {}),
      },
    });
  }

  /** For events that must not fail the request (e.g. failed-login records). */
  async recordSafely(entry: AuditEntry): Promise<void> {
    try {
      await this.record(entry);
    } catch (error) {
      this.logger.error({ err: error, action: entry.action }, 'Failed to write audit entry');
    }
  }
}

/** Defence in depth: drops sensitive-looking keys even if a caller passes them. */
export function redact(value: Prisma.InputJsonObject): Prisma.InputJsonObject {
  const out: Record<string, Prisma.InputJsonValue | null> = {};
  for (const [key, inner] of Object.entries(value)) {
    if (FORBIDDEN_KEYS.test(key)) continue;
    if (inner && typeof inner === 'object' && !Array.isArray(inner)) {
      out[key] = redact(inner as Prisma.InputJsonObject);
    } else {
      out[key] = inner as Prisma.InputJsonValue | null;
    }
  }
  return out;
}
