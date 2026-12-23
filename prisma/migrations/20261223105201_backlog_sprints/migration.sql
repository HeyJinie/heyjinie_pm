-- CreateEnum
CREATE TYPE "sprint_status" AS ENUM ('PLANNED', 'ACTIVE', 'COMPLETED');

-- CreateEnum
CREATE TYPE "sprint_scope_event_type" AS ENUM ('ADDED', 'REMOVED');

-- AlterTable
ALTER TABLE "tickets" ADD COLUMN     "backlog_rank" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "sprints" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "goal" VARCHAR(2000),
    "start_date" DATE,
    "end_date" DATE,
    "status" "sprint_status" NOT NULL DEFAULT 'PLANNED',
    "capacity_minutes" INTEGER,
    "committed_points" DECIMAL(8,2),
    "committed_minutes" INTEGER,
    "created_by_id" UUID NOT NULL,
    "started_by_id" UUID,
    "completed_by_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "started_at" TIMESTAMPTZ(3),
    "completed_at" TIMESTAMPTZ(3),
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "sprints_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sprint_tickets" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "sprint_id" UUID NOT NULL,
    "ticket_id" UUID NOT NULL,
    "rank" INTEGER NOT NULL DEFAULT 0,
    "added_by_id" UUID NOT NULL,
    "added_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "removed_at" TIMESTAMPTZ(3),

    CONSTRAINT "sprint_tickets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sprint_scope_events" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "sprint_id" UUID NOT NULL,
    "ticket_id" UUID NOT NULL,
    "actor_user_id" UUID,
    "type" "sprint_scope_event_type" NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sprint_scope_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sprint_metrics_snapshots" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "sprint_id" UUID NOT NULL,
    "committed_points" DECIMAL(8,2) NOT NULL,
    "completed_points" DECIMAL(8,2) NOT NULL,
    "committed_minutes" INTEGER NOT NULL,
    "completed_minutes" INTEGER NOT NULL,
    "completed_ticket_count" INTEGER NOT NULL,
    "incomplete_ticket_count" INTEGER NOT NULL,
    "captured_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sprint_metrics_snapshots_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "sprints_project_id_status_idx" ON "sprints"("project_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "sprints_organization_id_id_key" ON "sprints"("organization_id", "id");

-- CreateIndex
CREATE INDEX "sprint_tickets_ticket_id_removed_at_idx" ON "sprint_tickets"("ticket_id", "removed_at");

-- CreateIndex
CREATE UNIQUE INDEX "sprint_tickets_sprint_id_ticket_id_key" ON "sprint_tickets"("sprint_id", "ticket_id");

-- CreateIndex
CREATE INDEX "sprint_scope_events_sprint_id_created_at_idx" ON "sprint_scope_events"("sprint_id", "created_at");

-- CreateIndex
CREATE INDEX "sprint_metrics_snapshots_sprint_id_captured_at_idx" ON "sprint_metrics_snapshots"("sprint_id", "captured_at");

-- CreateIndex
CREATE INDEX "tickets_project_id_backlog_rank_idx" ON "tickets"("project_id", "backlog_rank");

-- AddForeignKey
ALTER TABLE "sprints" ADD CONSTRAINT "sprints_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sprints" ADD CONSTRAINT "sprints_organization_id_project_id_fkey" FOREIGN KEY ("organization_id", "project_id") REFERENCES "projects"("organization_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sprints" ADD CONSTRAINT "sprints_organization_id_created_by_id_fkey" FOREIGN KEY ("organization_id", "created_by_id") REFERENCES "users"("organization_id", "id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "sprints" ADD CONSTRAINT "sprints_organization_id_started_by_id_fkey" FOREIGN KEY ("organization_id", "started_by_id") REFERENCES "users"("organization_id", "id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "sprints" ADD CONSTRAINT "sprints_organization_id_completed_by_id_fkey" FOREIGN KEY ("organization_id", "completed_by_id") REFERENCES "users"("organization_id", "id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "sprint_tickets" ADD CONSTRAINT "sprint_tickets_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sprint_tickets" ADD CONSTRAINT "sprint_tickets_organization_id_sprint_id_fkey" FOREIGN KEY ("organization_id", "sprint_id") REFERENCES "sprints"("organization_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sprint_tickets" ADD CONSTRAINT "sprint_tickets_organization_id_ticket_id_fkey" FOREIGN KEY ("organization_id", "ticket_id") REFERENCES "tickets"("organization_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sprint_tickets" ADD CONSTRAINT "sprint_tickets_organization_id_added_by_id_fkey" FOREIGN KEY ("organization_id", "added_by_id") REFERENCES "users"("organization_id", "id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "sprint_scope_events" ADD CONSTRAINT "sprint_scope_events_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sprint_scope_events" ADD CONSTRAINT "sprint_scope_events_organization_id_sprint_id_fkey" FOREIGN KEY ("organization_id", "sprint_id") REFERENCES "sprints"("organization_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sprint_scope_events" ADD CONSTRAINT "sprint_scope_events_organization_id_ticket_id_fkey" FOREIGN KEY ("organization_id", "ticket_id") REFERENCES "tickets"("organization_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sprint_scope_events" ADD CONSTRAINT "sprint_scope_events_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sprint_metrics_snapshots" ADD CONSTRAINT "sprint_metrics_snapshots_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sprint_metrics_snapshots" ADD CONSTRAINT "sprint_metrics_snapshots_organization_id_sprint_id_fkey" FOREIGN KEY ("organization_id", "sprint_id") REFERENCES "sprints"("organization_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;
