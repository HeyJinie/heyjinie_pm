import type { PermissionKey } from '@hey/shared-types';
import type { LucideIcon } from 'lucide-react';
import {
  Bot,
  CalendarRange,
  ChartColumn,
  Clock,
  FolderKanban,
  Kanban,
  LayoutDashboard,
  ListTodo,
  MessagesSquare,
  Plug,
  Settings,
  SquareCheckBig,
  Users,
  UsersRound,
  Workflow,
} from 'lucide-react';

/** Delivery phase from docs/IMPLEMENTATION_PLAN.md in which a section becomes usable. */
export type DeliveryPhase = 0 | 1 | 2 | 3 | 4;

export interface NavItem {
  label: string;
  href: string;
  icon: LucideIcon;
  phase: DeliveryPhase;
  description: string;
  /** Shipped ahead of its phase as part of the current block. */
  live?: boolean;
  /** Shown only to users holding at least one of these permissions. */
  visibleWithAny?: PermissionKey[];
}

/** Any of these grants access to the Administration area. */
export const ADMIN_PERMISSIONS: PermissionKey[] = [
  'users.create',
  'users.update',
  'users.deactivate',
  'roles.manage',
  'departments.manage',
  'teams.manage',
  'organization.manage',
  'audit.read',
];

/** Main navigation, in PRD section 5.2 order. */
export const MAIN_NAV: readonly NavItem[] = [
  {
    label: 'Dashboard',
    href: '/dashboard',
    icon: LayoutDashboard,
    phase: 0,
    description: 'Your work, deadlines and project health at a glance.',
  },
  {
    label: 'My Work',
    href: '/my-work',
    icon: SquareCheckBig,
    phase: 1,
    description: 'Tickets assigned to you, reported by you and watched by you.',
    live: true,
  },
  {
    label: 'Projects',
    href: '/projects',
    icon: FolderKanban,
    phase: 1,
    description: 'Create projects, manage members and track delivery.',
    live: true,
    visibleWithAny: ['projects.read'],
  },
  {
    label: 'Teams',
    href: '/teams',
    icon: UsersRound,
    phase: 1,
    description: 'Teams, leads, members and capacity.',
    live: true,
    visibleWithAny: ['teams.read'],
  },
  {
    label: 'Employees',
    href: '/employees',
    icon: Users,
    phase: 1,
    description: 'Employee directory and profiles.',
    live: true,
    visibleWithAny: ['users.read'],
  },
  {
    label: 'Backlog',
    href: '/backlog',
    icon: ListTodo,
    phase: 2,
    description: 'Ranked product backlogs across your projects.',
    live: true,
    visibleWithAny: ['tickets.read'],
  },
  {
    label: 'Sprints',
    href: '/sprints',
    icon: CalendarRange,
    phase: 2,
    description: 'Sprint planning, active sprints and sprint reports.',
    live: true,
    visibleWithAny: ['tickets.read'],
  },
  {
    label: 'Board',
    href: '/board',
    icon: Kanban,
    phase: 2,
    description: 'Workflow columns for a project, with drag and drop.',
    live: true,
    visibleWithAny: ['tickets.read'],
  },
  {
    label: 'Time Tracking',
    href: '/time',
    icon: Clock,
    phase: 2,
    description: 'Timers, worklogs and timesheets.',
    live: true,
    visibleWithAny: ['worklogs.read_self'],
  },
  {
    label: 'Team Chat',
    href: '/chat',
    icon: MessagesSquare,
    phase: 2,
    description: 'Project, team and direct conversations.',
    live: true,
  },
  {
    label: 'AI Assistant',
    href: '/ai',
    icon: Bot,
    phase: 4,
    description: 'Permission-aware drafting and summaries.',
    live: true,
    visibleWithAny: ['ai.use'],
  },
  {
    label: 'Automation',
    href: '/automation',
    icon: Workflow,
    phase: 3,
    description: 'Rules that react to ticket, sprint and GitHub events.',
    live: true,
    visibleWithAny: ['automation.manage'],
  },
  {
    label: 'Analytics',
    href: '/analytics',
    icon: ChartColumn,
    phase: 4,
    description: 'Organization, project and team reports.',
    live: true,
    visibleWithAny: ['reports.read_project', 'reports.read_organization'],
  },
  {
    label: 'Integrations',
    href: '/integrations',
    icon: Plug,
    phase: 3,
    description: 'GitHub App installation and repository mapping.',
    live: true,
    visibleWithAny: ['integrations.manage'],
  },
  {
    label: 'Administration',
    href: '/admin',
    icon: Settings,
    phase: 1,
    description: 'Users, roles, departments, teams, workflows and audit logs.',
    live: true,
    visibleWithAny: ADMIN_PERMISSIONS,
  },
];

/** Phase whose work has shipped. Sections from later phases render as "planned". */
export const CURRENT_PHASE: DeliveryPhase = 4;

export function isAvailable(item: NavItem, currentPhase: DeliveryPhase = CURRENT_PHASE): boolean {
  return item.live === true || item.phase <= currentPhase;
}

/** Sections a user may see in navigation. Visibility is UI-only; the API enforces access. */
export function visibleNav(permissions: readonly PermissionKey[]): NavItem[] {
  return MAIN_NAV.filter(
    (item) => !item.visibleWithAny || item.visibleWithAny.some((key) => permissions.includes(key)),
  );
}

/** Finds the nav item that owns a pathname, e.g. "/projects/HEY/board" → Projects. */
export function findNavItem(pathname: string): NavItem | undefined {
  return MAIN_NAV.find((item) => pathname === item.href || pathname.startsWith(`${item.href}/`));
}
