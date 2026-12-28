import type { UserRef } from './people';

export const WORKLOG_SOURCES = ['MANUAL', 'TIMER'] as const;
export type WorklogSource = (typeof WORKLOG_SOURCES)[number];
export const WORKLOG_APPROVALS = ['PENDING', 'APPROVED', 'REJECTED'] as const;
export type WorklogApproval = (typeof WORKLOG_APPROVALS)[number];

export interface WorklogItem {
  id: string;
  ticket: { id: string; key: string; title: string };
  user: UserRef;
  startedAt: string;
  minutes: number;
  description: string;
  source: WorklogSource;
  approval: WorklogApproval;
  createdAt: string;
}

export interface ActiveTimerItem {
  id: string;
  ticket: { id: string; key: string; title: string };
  startedAt: string;
  elapsedMinutes: number;
}

export interface TimesheetRow {
  user: UserRef;
  date: string;
  minutes: number;
  estimateMinutes: number;
}

export interface TimesheetReport {
  from: string;
  to: string;
  totalMinutes: number;
  rows: TimesheetRow[];
}

export interface NotificationItem {
  id: string;
  eventType: string;
  title: string;
  body: string;
  href: string | null;
  readAt: string | null;
  createdAt: string;
}

export interface NotificationPreferenceItem {
  eventType: string;
  channel: 'IN_APP' | 'EMAIL';
  enabled: boolean;
}

export const CHAT_CHANNEL_TYPES = [
  'DM',
  'GROUP',
  'PROJECT_PUBLIC',
  'PROJECT_PRIVATE',
  'TEAM',
  'ANNOUNCEMENT',
] as const;
export type ChatChannelType = (typeof CHAT_CHANNEL_TYPES)[number];

export interface ChatChannelItem {
  id: string;
  type: ChatChannelType;
  name: string;
  projectId: string | null;
  teamId: string | null;
  unreadCount: number;
  lastMessageAt: string | null;
  /** The other person in a direct chat. Null for group and project channels. */
  peer: UserRef | null;
}

/** One employee in the chat list, with live presence and any existing DM. */
export interface ChatContactItem {
  id: string;
  name: string;
  email: string;
  avatarUrl: string | null;
  designation: string | null;
  online: boolean;
  lastSeenAt: string | null;
  dmChannelId: string | null;
  unreadCount: number;
}

export interface ChatMessageItem {
  id: string;
  channelId: string;
  author: UserRef;
  parentId: string | null;
  body: string;
  ticketKey: string | null;
  editedAt: string | null;
  deletedAt: string | null;
  createdAt: string;
  pinned: boolean;
  attachments: { id: string; originalName: string; mimeType: string; sizeBytes: number }[];
}

export interface SprintChartPoint {
  date: string;
  remainingPoints: string;
  completedPoints: string;
  remainingMinutes: number;
  completedMinutes: number;
}

export interface SprintReport {
  sprintId: string;
  name: string;
  committedPoints: string;
  completedPoints: string;
  velocityPoints: string;
  commitmentVsCompletion: string;
  burndown: SprintChartPoint[];
  burnup: SprintChartPoint[];
  carryoverCount: number;
  scopeAdded: number;
  scopeRemoved: number;
}
