-- AlterTable
ALTER TABLE "users" ADD COLUMN     "avatar_file_id" UUID;

-- CreateTable
CREATE TABLE "saved_ticket_filters" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "query" JSONB NOT NULL,
    "is_shared" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "saved_ticket_filters_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ticket_templates" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "description" VARCHAR(300),
    "type" "ticket_type" NOT NULL DEFAULT 'TASK',
    "priority" "ticket_priority" NOT NULL DEFAULT 'MEDIUM',
    "title_prefix" VARCHAR(80),
    "body" TEXT,
    "acceptance_criteria" TEXT,
    "estimate_minutes" INTEGER,
    "story_points" DECIMAL(6,2),
    "label_ids" UUID[],
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ticket_templates_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "saved_ticket_filters_project_id_is_shared_idx" ON "saved_ticket_filters"("project_id", "is_shared");

-- CreateIndex
CREATE UNIQUE INDEX "saved_ticket_filters_project_id_owner_id_name_key" ON "saved_ticket_filters"("project_id", "owner_id", "name");

-- CreateIndex
CREATE INDEX "ticket_templates_project_id_is_active_idx" ON "ticket_templates"("project_id", "is_active");

-- CreateIndex
CREATE UNIQUE INDEX "ticket_templates_project_id_name_key" ON "ticket_templates"("project_id", "name");

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_organization_id_avatar_file_id_fkey" FOREIGN KEY ("organization_id", "avatar_file_id") REFERENCES "file_assets"("organization_id", "id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "saved_ticket_filters" ADD CONSTRAINT "saved_ticket_filters_organization_id_project_id_fkey" FOREIGN KEY ("organization_id", "project_id") REFERENCES "projects"("organization_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "saved_ticket_filters" ADD CONSTRAINT "saved_ticket_filters_organization_id_owner_id_fkey" FOREIGN KEY ("organization_id", "owner_id") REFERENCES "users"("organization_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ticket_templates" ADD CONSTRAINT "ticket_templates_organization_id_project_id_fkey" FOREIGN KEY ("organization_id", "project_id") REFERENCES "projects"("organization_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ticket_templates" ADD CONSTRAINT "ticket_templates_organization_id_created_by_id_fkey" FOREIGN KEY ("organization_id", "created_by_id") REFERENCES "users"("organization_id", "id") ON DELETE NO ACTION ON UPDATE NO ACTION;
