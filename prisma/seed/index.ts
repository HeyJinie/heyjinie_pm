/**
 * Development seed. Idempotent: safe to run repeatedly.
 * Refuses to run in production. Demo accounts are clearly labelled and use
 * SEED_DEMO_PASSWORD from .env (local only).
 *
 * Requires the shared packages to be built (pnpm build:packages).
 */
import { createHash, randomBytes } from 'node:crypto';
import {
  DEFAULT_WORKFLOW_KEY,
  DEFAULT_WORKFLOW_STATUSES,
  DEFAULT_WORKFLOW_TRANSITIONS,
  PERMISSION_KEYS,
  PERMISSIONS,
  SUPER_ADMIN_ROLE,
  SYSTEM_ROLES,
} from '@hey/shared-types';
import { PrismaClient, type UserStatus } from '@prisma/client';
import argon2 from 'argon2';

const prisma = new PrismaClient();

async function ensureProjectWorkflow(organizationId: string, projectId: string) {
  const existing = await prisma.workflowDefinition.findUnique({ where: { projectId } });
  if (existing) {
    await prisma.projectTicketCounter.upsert({
      where: { projectId },
      update: {},
      create: { projectId, organizationId, nextNumber: 101 },
    });
    return;
  }

  let template = await prisma.workflowDefinition.findFirst({
    where: { organizationId, projectId: null, key: DEFAULT_WORKFLOW_KEY },
    include: { statuses: true, transitions: true },
  });
  if (!template) {
    const created = await prisma.workflowDefinition.create({
      data: {
        organizationId,
        key: DEFAULT_WORKFLOW_KEY,
        name: 'Default Scrum workflow',
        isDefault: true,
      },
    });
    const statusIds = new Map<string, string>();
    for (const [position, status] of DEFAULT_WORKFLOW_STATUSES.entries()) {
      const row = await prisma.workflowStatus.create({
        data: {
          organizationId,
          workflowId: created.id,
          key: status.key,
          name: status.name,
          category: status.category,
          position,
          isInitial: status.isInitial === true,
        },
      });
      statusIds.set(status.key, row.id);
    }
    for (const transition of DEFAULT_WORKFLOW_TRANSITIONS) {
      await prisma.workflowTransition.create({
        data: {
          organizationId,
          workflowId: created.id,
          fromStatusId: statusIds.get(transition.from)!,
          toStatusId: statusIds.get(transition.to)!,
          name: transition.name,
          allowedRoleKeys: [...(transition.allowedRoleKeys ?? [])],
          requiredFields: [...(transition.requiredFields ?? [])],
          requireAcceptanceCriteria: transition.requireAcceptanceCriteria === true,
          requireCodeReviewUrl: transition.requireCodeReviewUrl === true,
        },
      });
    }
    template = await prisma.workflowDefinition.findUniqueOrThrow({
      where: { id: created.id },
      include: { statuses: true, transitions: true },
    });
  }

  const copy = await prisma.workflowDefinition.create({
    data: {
      organizationId,
      projectId,
      key: template.key,
      name: template.name,
    },
  });
  const statusIds = new Map<string, string>();
  for (const status of template.statuses) {
    const row = await prisma.workflowStatus.create({
      data: {
        organizationId,
        workflowId: copy.id,
        key: status.key,
        name: status.name,
        category: status.category,
        position: status.position,
        isInitial: status.isInitial,
      },
    });
    statusIds.set(status.id, row.id);
  }
  for (const transition of template.transitions) {
    await prisma.workflowTransition.create({
      data: {
        organizationId,
        workflowId: copy.id,
        fromStatusId: statusIds.get(transition.fromStatusId)!,
        toStatusId: statusIds.get(transition.toStatusId)!,
        name: transition.name,
        allowedRoleKeys: transition.allowedRoleKeys,
        requiredFields: transition.requiredFields,
        requireAcceptanceCriteria: transition.requireAcceptanceCriteria,
        requireCodeReviewUrl: transition.requireCodeReviewUrl,
      },
    });
  }
  await prisma.projectTicketCounter.upsert({
    where: { projectId },
    update: {},
    create: { projectId, organizationId, nextNumber: 101 },
  });
}

const ORG_SLUG = 'internal-company';
const DEMO_DOMAIN = 'demo.heyjinie.local';

const DEPARTMENTS = ['Management', 'Development', 'Design', 'QA', 'Operations'];
const TEAMS = ['Frontend', 'Backend', 'Mobile', 'UI/UX', 'QA'];

const DEMO_USERS: {
  name: string;
  local: string;
  status: UserStatus;
  role: string;
  designation: string;
  department: string;
  teams: string[];
}[] = [
  {
    name: 'Demo Admin',
    local: 'admin',
    status: 'ACTIVE',
    role: SUPER_ADMIN_ROLE,
    designation: 'Platform Administrator',
    department: 'Management',
    teams: [],
  },
  {
    name: 'Demo Project Manager',
    local: 'pm',
    status: 'ACTIVE',
    role: 'project_manager',
    designation: 'Project Manager',
    department: 'Management',
    teams: [],
  },
  {
    name: 'Demo Developer',
    local: 'dev',
    status: 'ACTIVE',
    role: 'developer',
    designation: 'Software Engineer',
    department: 'Development',
    teams: ['Frontend', 'Backend'],
  },
  {
    name: 'Demo QA Engineer',
    local: 'qa',
    status: 'ACTIVE',
    role: 'qa_engineer',
    designation: 'QA Engineer',
    department: 'QA',
    teams: ['QA'],
  },
  {
    name: 'Demo Invited Employee',
    local: 'invited',
    status: 'INVITED',
    role: 'employee',
    designation: 'Designer',
    department: 'Design',
    teams: [],
  },
];

async function main(): Promise<void> {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Refusing to run the development seed with NODE_ENV=production.');
  }
  const demoPassword = process.env.SEED_DEMO_PASSWORD;
  if (!demoPassword || demoPassword.length < 12) {
    throw new Error('Set SEED_DEMO_PASSWORD (12+ characters) in .env before seeding.');
  }

  const organization = await prisma.organization.upsert({
    where: { slug: ORG_SLUG },
    update: {},
    create: { name: 'Internal Company', slug: ORG_SLUG, timezone: 'Asia/Karachi' },
  });
  const organizationId = organization.id;

  // Permission catalogue and system roles (the API also syncs these on startup).
  for (const key of PERMISSION_KEYS) {
    await prisma.permission.upsert({
      where: { key },
      update: { ...PERMISSIONS[key] },
      create: { key, ...PERMISSIONS[key] },
    });
  }
  const permissionIds = new Map(
    (await prisma.permission.findMany({ select: { id: true, key: true } })).map((p) => [
      p.key,
      p.id,
    ]),
  );
  const roleIds = new Map<string, string>();
  for (const definition of SYSTEM_ROLES) {
    const existing = await prisma.role.findUnique({
      where: { organizationId_key: { organizationId, key: definition.key } },
    });
    const role =
      existing ??
      (await prisma.role.create({
        data: {
          organizationId,
          key: definition.key,
          name: definition.name,
          description: definition.description,
          isSystem: true,
        },
      }));
    if (!existing || definition.key === SUPER_ADMIN_ROLE) {
      await prisma.rolePermission.createMany({
        data: definition.permissions.map((key) => ({
          roleId: role.id,
          permissionId: permissionIds.get(key)!,
        })),
        skipDuplicates: true,
      });
    }
    roleIds.set(definition.key, role.id);
  }

  const departmentIds = new Map<string, string>();
  for (const name of DEPARTMENTS) {
    const department = await prisma.department.upsert({
      where: { organizationId_name: { organizationId, name } },
      update: {},
      create: { organizationId, name },
    });
    departmentIds.set(name, department.id);
  }

  const teamIds = new Map<string, string>();
  for (const name of TEAMS) {
    const team = await prisma.team.upsert({
      where: { organizationId_name: { organizationId, name } },
      update: {},
      create: { organizationId, name, capacityMinutesPerWeek: 4 * 40 * 60 },
    });
    teamIds.set(name, team.id);
  }

  // Same Argon2id parameters as the API's PasswordService.
  const passwordHash = await argon2.hash(demoPassword, {
    type: argon2.argon2id,
    memoryCost: 19_456,
    timeCost: 2,
    parallelism: 1,
  });

  for (const demo of DEMO_USERS) {
    const email = `${demo.local}@${DEMO_DOMAIN}`;
    // Existing demo users keep their state (password, status, edits) on re-seed;
    // only missing profile links are filled in.
    const existing = await prisma.user.findUnique({
      where: { organizationId_email: { organizationId, email } },
    });
    const user =
      existing ??
      (await prisma.user.create({
        data: {
          organizationId,
          name: demo.name,
          email,
          status: demo.status,
          passwordHash: demo.status === 'ACTIVE' ? passwordHash : null,
          designation: demo.designation,
          departmentId: departmentIds.get(demo.department)!,
          employmentType: 'FULL_TIME',
        },
      }));
    if (existing && !existing.departmentId) {
      await prisma.user.update({
        where: { id: existing.id },
        data: { departmentId: departmentIds.get(demo.department)!, designation: demo.designation },
      });
    }
    const hasAnyRole = await prisma.userRole.count({ where: { userId: user.id } });
    if (hasAnyRole === 0) {
      await prisma.userRole.create({
        data: { organizationId, userId: user.id, roleId: roleIds.get(demo.role)! },
      });
    }
    for (const team of demo.teams) {
      await prisma.teamMember.upsert({
        where: { teamId_userId: { teamId: teamIds.get(team)!, userId: user.id } },
        update: {},
        create: { organizationId, teamId: teamIds.get(team)!, userId: user.id },
      });
    }
  }

  // A fresh invitation link for the invited demo user on every seed run.
  const invited = await prisma.user.findUniqueOrThrow({
    where: { organizationId_email: { organizationId, email: `invited@${DEMO_DOMAIN}` } },
  });
  let invitationUrl: string | null = null;
  if (invited.status === 'INVITED') {
    const token = randomBytes(32).toString('base64url');
    await prisma.userInvitation.updateMany({
      where: { userId: invited.id, acceptedAt: null, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    await prisma.userInvitation.create({
      data: {
        organizationId,
        userId: invited.id,
        tokenHash: createHash('sha256').update(token).digest('hex'),
        expiresAt: new Date(Date.now() + 7 * 86_400_000),
      },
    });
    invitationUrl = `${process.env.WEB_APP_URL ?? 'http://localhost:3000'}/invite/${token}`;
  }

  const pmUser = await prisma.user.findUniqueOrThrow({
    where: { organizationId_email: { organizationId, email: `pm@${DEMO_DOMAIN}` } },
  });
  const adminUser = await prisma.user.findUniqueOrThrow({
    where: { organizationId_email: { organizationId, email: `admin@${DEMO_DOMAIN}` } },
  });
  const devUser = await prisma.user.findUniqueOrThrow({
    where: { organizationId_email: { organizationId, email: `dev@${DEMO_DOMAIN}` } },
  });
  const qaUser = await prisma.user.findUniqueOrThrow({
    where: { organizationId_email: { organizationId, email: `qa@${DEMO_DOMAIN}` } },
  });
  const pmRole = roleIds.get('project_manager')!;
  const developerRole = roleIds.get('developer')!;
  const qaRole = roleIds.get('qa_engineer')!;
  const demoProjects = [
    { key: 'HEY', name: 'Heyjinie' },
    { key: 'TAC', name: 'Tackon FSM' },
    { key: 'JOBS', name: 'Jobs Platform' },
  ];
  for (const demo of demoProjects) {
    const project = await prisma.project.upsert({
      where: { organizationId_key: { organizationId, key: demo.key } },
      update: {},
      create: {
        organizationId,
        key: demo.key,
        name: demo.name,
        ownerId: adminUser.id,
        managerId: pmUser.id,
        status: 'ACTIVE',
        visibility: 'PRIVATE',
      },
    });
    const members = [
      { userId: adminUser.id, roleId: roleIds.get(SUPER_ADMIN_ROLE)! },
      { userId: pmUser.id, roleId: pmRole },
      { userId: devUser.id, roleId: developerRole },
      { userId: qaUser.id, roleId: qaRole },
    ];
    for (const member of members) {
      await prisma.projectMember.upsert({
        where: { projectId_userId: { projectId: project.id, userId: member.userId } },
        update: {},
        create: { organizationId, projectId: project.id, ...member },
      });
    }
    await ensureProjectWorkflow(organizationId, project.id);
  }

  const hey = await prisma.project.findUniqueOrThrow({
    where: { organizationId_key: { organizationId, key: 'HEY' } },
  });
  const heyWorkflow = await prisma.workflowDefinition.findUniqueOrThrow({
    where: { projectId: hey.id },
    include: { statuses: true },
  });
  const backlog = heyWorkflow.statuses.find((status) => status.key === 'backlog')!;
  const today = new Date();
  const isoDate = (offsetDays: number) => {
    const value = new Date(
      Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()),
    );
    value.setUTCDate(value.getUTCDate() + offsetDays);
    return value;
  };
  const sampleTickets = [
    {
      number: 101,
      title: 'Set up the Heyjinie workspace',
      type: 'TASK' as const,
      assigneeId: pmUser.id,
      dueDate: isoDate(-1),
    },
    {
      number: 102,
      title: 'Fix sign-in redirect after invite',
      type: 'BUG' as const,
      assigneeId: devUser.id,
      dueDate: isoDate(3),
    },
  ];
  for (const sample of sampleTickets) {
    const ticket = await prisma.ticket.upsert({
      where: { organizationId_key: { organizationId, key: `HEY-${sample.number}` } },
      update: {
        dueDate: sample.dueDate,
        assigneeId: sample.assigneeId,
        storyPoints: sample.number === 101 ? 3 : 2,
        estimateMinutes: sample.number === 101 ? 240 : 180,
      },
      create: {
        organizationId,
        projectId: hey.id,
        ticketNumber: sample.number,
        key: `HEY-${sample.number}`,
        title: sample.title,
        type: sample.type,
        statusId: backlog.id,
        reporterId: pmUser.id,
        assigneeId: sample.assigneeId,
        dueDate: sample.dueDate,
        backlogRank: sample.number * 1000,
        storyPoints: sample.number === 101 ? 3 : 2,
        estimateMinutes: sample.number === 101 ? 240 : 180,
      },
    });
    await prisma.ticketWatcher.upsert({
      where: { ticketId_userId: { ticketId: ticket.id, userId: qaUser.id } },
      update: {},
      create: { organizationId, ticketId: ticket.id, userId: qaUser.id },
    });
    const activityCount = await prisma.ticketActivity.count({ where: { ticketId: ticket.id } });
    if (activityCount === 0) {
      await prisma.ticketActivity.create({
        data: {
          organizationId,
          ticketId: ticket.id,
          actorUserId: pmUser.id,
          action: 'ticket.created',
          summary: `Created ${ticket.key}`,
        },
      });
    }
  }
  const heyMax = await prisma.ticket.aggregate({
    where: { projectId: hey.id },
    _max: { ticketNumber: true },
  });
  const heyNext = Math.max(103, (heyMax._max.ticketNumber ?? 100) + 1);
  await prisma.projectTicketCounter.upsert({
    where: { projectId: hey.id },
    update: { nextNumber: heyNext },
    create: { projectId: hey.id, organizationId, nextNumber: heyNext },
  });

  const heyTickets = await prisma.ticket.findMany({
    where: { projectId: hey.id, deletedAt: null },
    orderBy: { ticketNumber: 'asc' },
    select: { id: true, ticketNumber: true, backlogRank: true },
  });
  for (const ticket of heyTickets) {
    if (ticket.backlogRank === 0) {
      await prisma.ticket.update({
        where: { id: ticket.id },
        data: { backlogRank: ticket.ticketNumber * 1000 },
      });
    }
  }
  const sprintStart = isoDate(0);
  const sprintEnd = isoDate(13);
  let planned = await prisma.sprint.findFirst({
    where: { projectId: hey.id, name: 'HEY Sprint 1' },
  });
  if (!planned) {
    planned = await prisma.sprint.create({
      data: {
        organizationId,
        projectId: hey.id,
        name: 'HEY Sprint 1',
        goal: 'Ship the first workspace fixes.',
        startDate: sprintStart,
        endDate: sprintEnd,
        createdById: pmUser.id,
      },
    });
  }
  const hey102 = heyTickets.find((ticket) => ticket.ticketNumber === 102);
  if (hey102) {
    await prisma.sprintTicket.upsert({
      where: { sprintId_ticketId: { sprintId: planned.id, ticketId: hey102.id } },
      update: {},
      create: {
        organizationId,
        sprintId: planned.id,
        ticketId: hey102.id,
        addedById: pmUser.id,
        rank: 1000,
      },
    });
  }

  console.warn(`\nSeeded "${organization.name}" (${organizationId}).`);
  console.warn(`Departments: ${DEPARTMENTS.join(', ')}. Teams: ${TEAMS.join(', ')}.`);
  console.warn('Projects: HEY, TAC, JOBS.');
  console.warn('Demo accounts (local only), password from SEED_DEMO_PASSWORD:');
  for (const demo of DEMO_USERS.filter((u) => u.status === 'ACTIVE')) {
    console.warn(`  ${demo.local}@${DEMO_DOMAIN}  (${demo.role})`);
  }
  if (invitationUrl)
    console.warn(`Invitation link for invited@${DEMO_DOMAIN}:\n  ${invitationUrl}\n`);
}

main()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => {
    void prisma.$disconnect();
  });
