import { Injectable } from '@nestjs/common';
import type { PermissionKey } from '@hey/shared-types';
import type { AuthContext } from '../auth/auth-context';
import { AppException } from '../common/http/app-exception';
import { PrismaService } from '../prisma/prisma.service';
import { ProjectAccessService, type ProjectAccess } from '../projects/project-access.service';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TICKET_KEY = /^([A-Z0-9]{2,10})-(\d+)$/i;

export type TicketAccess = ProjectAccess & { ticketId: string; ticketKey: string };

@Injectable()
export class TicketAccessService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly projects: ProjectAccessService,
  ) {}

  async requireVisible(
    auth: AuthContext,
    idOrKey: string,
    orgPermissions: Set<PermissionKey>,
  ): Promise<TicketAccess> {
    const ticket = await this.findTicket(auth.organizationId, idOrKey);
    if (!ticket) throw AppException.notFound('Ticket not found.');
    const access = await this.projects.requireVisible(auth, ticket.projectId, orgPermissions);
    this.projects.requirePermission(access, 'tickets.read');
    return { ...access, ticketId: ticket.id, ticketKey: ticket.key };
  }

  async findTicket(organizationId: string, idOrKey: string) {
    if (UUID.test(idOrKey)) {
      return this.prisma.ticket.findFirst({
        where: { id: idOrKey, organizationId, deletedAt: null },
        select: { id: true, key: true, projectId: true },
      });
    }
    const match = TICKET_KEY.exec(idOrKey.trim());
    if (!match) return null;
    return this.prisma.ticket.findFirst({
      where: { organizationId, key: `${match[1]!.toUpperCase()}-${match[2]}`, deletedAt: null },
      select: { id: true, key: true, projectId: true },
    });
  }
}
