/**
 * Permission catalogue (PRD 3.2). The API syncs it into the `permissions`
 * table on startup. Additions to the PRD list are marked and recorded in
 * docs/architecture/authorization.md.
 */
export const PERMISSIONS = {
  // Users and organization
  'users.read': { category: 'users', description: 'View the employee directory and profiles' },
  'users.create': { category: 'users', description: 'Invite new employees' },
  'users.update': { category: 'users', description: 'Edit employee profiles' },
  'users.deactivate': {
    category: 'users',
    description: 'Deactivate or reactivate employees and revoke their sessions',
  },
  'roles.manage': {
    category: 'users',
    description: 'Create roles, edit permissions, assign roles',
  },
  /** Addition: PRD 4.2 organization settings need an explicit permission. */
  'organization.manage': { category: 'organization', description: 'Edit organization settings' },
  /** Addition: PRD 4.2 departments need an explicit permission. */
  'departments.manage': {
    category: 'organization',
    description: 'Create, edit and deactivate departments',
  },
  'teams.read': { category: 'organization', description: 'View teams and their members' },
  'teams.manage': { category: 'organization', description: 'Create and edit teams and members' },
  // Projects
  'projects.create': { category: 'projects', description: 'Create projects' },
  'projects.read': { category: 'projects', description: 'View projects you belong to' },
  'projects.update': { category: 'projects', description: 'Edit project details and settings' },
  'projects.archive': { category: 'projects', description: 'Archive and restore projects' },
  'projects.manage_members': {
    category: 'projects',
    description: 'Add and remove project members',
  },
  // Tickets
  'tickets.create': { category: 'tickets', description: 'Create tickets' },
  'tickets.read': { category: 'tickets', description: 'View tickets' },
  'tickets.update': { category: 'tickets', description: 'Edit tickets' },
  'tickets.delete': { category: 'tickets', description: 'Delete tickets' },
  'tickets.assign': { category: 'tickets', description: 'Assign tickets to people' },
  'tickets.transition': { category: 'tickets', description: 'Move tickets through the workflow' },
  'tickets.manage_fields': {
    category: 'tickets',
    description: 'Manage workflows, custom fields and labels',
  },
  // Scrum and time
  'sprints.manage': { category: 'scrum', description: 'Plan, start and complete sprints' },
  'worklogs.create': { category: 'time', description: 'Log your own time' },
  'worklogs.read_self': { category: 'time', description: 'View your own worklogs' },
  'worklogs.read_team': { category: 'time', description: "View your teams' worklogs" },
  'worklogs.approve': { category: 'time', description: 'Approve worklogs' },
  // Reporting and platform
  'reports.read_project': { category: 'reports', description: 'View project reports' },
  'reports.read_organization': { category: 'reports', description: 'View organization reports' },
  'chat.manage_channels': { category: 'platform', description: 'Create and manage chat channels' },
  'automation.manage': { category: 'platform', description: 'Create and manage automation rules' },
  'integrations.manage': { category: 'platform', description: 'Configure GitHub and integrations' },
  'ai.use': { category: 'platform', description: 'Use the AI assistant' },
  'audit.read': { category: 'platform', description: 'View the audit log' },
} as const satisfies Record<string, { category: string; description: string }>;

export type PermissionKey = keyof typeof PERMISSIONS;
export const PERMISSION_KEYS = Object.keys(PERMISSIONS) as PermissionKey[];

const TICKET_WORK: PermissionKey[] = [
  'projects.read',
  'tickets.create',
  'tickets.read',
  'tickets.update',
  'tickets.transition',
  'worklogs.create',
  'worklogs.read_self',
  'users.read',
  'teams.read',
];

/** Default roles from PRD 3.1, created for every organization. */
export const SYSTEM_ROLES: readonly {
  key: string;
  name: string;
  description: string;
  permissions: readonly PermissionKey[];
}[] = [
  {
    key: 'super_admin',
    name: 'Super Admin',
    description: 'Complete platform administration. Always has every permission.',
    permissions: PERMISSION_KEYS,
  },
  {
    key: 'org_admin',
    name: 'Organization Admin',
    description: 'Manages users, departments, teams and organization settings.',
    // Includes the baseline work permissions: admins are employees too, and
    // the anti-escalation rule requires holding a role's permissions to grant it.
    permissions: [
      ...TICKET_WORK,
      'users.create',
      'users.update',
      'users.deactivate',
      'roles.manage',
      'organization.manage',
      'departments.manage',
      'teams.manage',
      'projects.create',
      'reports.read_organization',
      'worklogs.read_team',
      'chat.manage_channels',
      'integrations.manage',
      'automation.manage',
      'audit.read',
      'ai.use',
    ],
  },
  {
    key: 'project_manager',
    name: 'Project Manager',
    description: 'Manages assigned projects, members, scope, timelines and reports.',
    permissions: [
      ...TICKET_WORK,
      'projects.create',
      'projects.update',
      'projects.archive',
      'projects.manage_members',
      'tickets.delete',
      'tickets.assign',
      'tickets.manage_fields',
      'sprints.manage',
      'worklogs.read_team',
      'worklogs.approve',
      'reports.read_project',
      'ai.use',
    ],
  },
  {
    key: 'scrum_master',
    name: 'Scrum Master',
    description: 'Manages backlog refinement, sprint planning and Scrum ceremonies.',
    permissions: [
      ...TICKET_WORK,
      'tickets.assign',
      'sprints.manage',
      'worklogs.read_team',
      'reports.read_project',
      'ai.use',
    ],
  },
  {
    key: 'team_lead',
    name: 'Team Lead',
    description: 'Supervises team work, assignments, reviews and workload.',
    permissions: [
      ...TICKET_WORK,
      'tickets.assign',
      'worklogs.read_team',
      'worklogs.approve',
      'reports.read_project',
      'ai.use',
    ],
  },
  {
    key: 'developer',
    name: 'Developer',
    description: 'Works on development tickets and GitHub-linked work.',
    permissions: [...TICKET_WORK, 'ai.use'],
  },
  {
    key: 'designer',
    name: 'UI/UX Designer',
    description: 'Works on design tickets and reviews.',
    permissions: [...TICKET_WORK, 'ai.use'],
  },
  {
    key: 'qa_engineer',
    name: 'QA Engineer',
    description: 'Validates work, creates and updates bugs, records test results.',
    permissions: [...TICKET_WORK, 'ai.use'],
  },
  {
    key: 'employee',
    name: 'Employee',
    description: 'Accesses authorized projects and assigned work.',
    permissions: TICKET_WORK,
  },
  {
    key: 'viewer',
    name: 'Viewer',
    description: 'Read-only access to authorized resources.',
    permissions: ['projects.read', 'tickets.read', 'users.read', 'teams.read'],
  },
];

export const SUPER_ADMIN_ROLE = 'super_admin';
/** Role given to newly invited employees unless the inviter chooses others. */
export const DEFAULT_ROLE = 'employee';
