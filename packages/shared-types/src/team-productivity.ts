import type { UserRef } from './people';
import type { TicketPriority, TicketType } from './tickets';

export interface SavedTicketFilterItem {
  id: string;
  name: string;
  isShared: boolean;
  /** True when the caller owns it and may edit or delete it. */
  mine: boolean;
  owner: UserRef;
  query: {
    q?: string;
    statusId?: string;
    type?: TicketType;
    priority?: TicketPriority;
    assigneeId?: string;
    reporterId?: string;
    labelId?: string;
    sort?: string;
  };
  updatedAt: string;
}

export type BulkEditOutcome =
  | { ticketId: string; key: string | null; ok: true }
  | { ticketId: string; key: string | null; ok: false; code: string; message: string };

export interface BulkEditResult {
  updated: number;
  failed: number;
  results: BulkEditOutcome[];
}

export interface TicketTemplateItem {
  id: string;
  name: string;
  description: string | null;
  type: TicketType;
  priority: TicketPriority;
  titlePrefix: string | null;
  body: string | null;
  acceptanceCriteria: string | null;
  estimateMinutes: number | null;
  storyPoints: number | null;
  labelIds: string[];
  isActive: boolean;
  updatedAt: string;
}
