-- CreateEnum
CREATE TYPE "PermitStatus" AS ENUM ('NOT_STARTED', 'FILED', 'APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "PermitCategory" AS ENUM ('FOOD_SAFETY', 'FIRE_SAFETY', 'MUNICIPAL', 'LABOUR', 'BUILDING', 'ADVERTISING', 'TAXATION', 'EXCISE', 'HEALTH', 'ENVIRONMENT');

-- CreateTable
CREATE TABLE "cities" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "state" TEXT NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "cities_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "permits" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "description" TEXT,
    "issuing_authority" TEXT NOT NULL,
    "category" "PermitCategory" NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "permits_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "permit_rules" (
    "id" UUID NOT NULL,
    "permit_id" UUID NOT NULL,
    "city_id" UUID,
    "conditions" JSONB NOT NULL DEFAULT '{}',
    "lead_time_days" INTEGER NOT NULL,
    "issuing_authority" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "rule_version" INTEGER NOT NULL DEFAULT 1,
    "rationale" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "permit_rules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "permit_dependencies" (
    "id" UUID NOT NULL,
    "permit_rule_id" UUID NOT NULL,
    "prerequisite_permit_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "permit_dependencies_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "store_projects" (
    "id" UUID NOT NULL,
    "project_name" TEXT NOT NULL,
    "city_id" UUID NOT NULL,
    "area_sq_ft" INTEGER NOT NULL,
    "seating_capacity" INTEGER NOT NULL,
    "serves_food" BOOLEAN NOT NULL,
    "serves_alcohol" BOOLEAN NOT NULL,
    "has_signage" BOOLEAN NOT NULL,
    "project_start_date" DATE NOT NULL,
    "planned_opening_date" DATE,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "store_projects_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "project_permits" (
    "id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "permit_id" UUID NOT NULL,
    "permit_rule_id" UUID NOT NULL,
    "status" "PermitStatus" NOT NULL DEFAULT 'NOT_STARTED',
    "filed_at" DATE,
    "approved_at" DATE,
    "estimated_completion_date" DATE,
    "notes" TEXT,
    "issuing_authority" TEXT NOT NULL,
    "lead_time_days" INTEGER NOT NULL,
    "rule_version" INTEGER NOT NULL,
    "prerequisite_codes" TEXT[],
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "project_permits_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "permit_status_history" (
    "id" UUID NOT NULL,
    "project_permit_id" UUID NOT NULL,
    "previous_status" "PermitStatus",
    "new_status" "PermitStatus" NOT NULL,
    "remarks" TEXT,
    "changed_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "permit_status_history_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "cities_code_key" ON "cities"("code");

-- CreateIndex
CREATE UNIQUE INDEX "permits_code_key" ON "permits"("code");

-- CreateIndex
CREATE INDEX "permits_category_idx" ON "permits"("category");

-- CreateIndex
CREATE INDEX "permit_rules_city_id_is_active_idx" ON "permit_rules"("city_id", "is_active");

-- CreateIndex
CREATE INDEX "permit_rules_permit_id_idx" ON "permit_rules"("permit_id");

-- CreateIndex
CREATE INDEX "permit_dependencies_prerequisite_permit_id_idx" ON "permit_dependencies"("prerequisite_permit_id");

-- CreateIndex
CREATE UNIQUE INDEX "permit_dependencies_permit_rule_id_prerequisite_permit_id_key" ON "permit_dependencies"("permit_rule_id", "prerequisite_permit_id");

-- CreateIndex
CREATE INDEX "store_projects_city_id_idx" ON "store_projects"("city_id");

-- CreateIndex
CREATE INDEX "store_projects_created_at_idx" ON "store_projects"("created_at");

-- CreateIndex
CREATE INDEX "project_permits_project_id_status_idx" ON "project_permits"("project_id", "status");

-- CreateIndex
CREATE INDEX "project_permits_permit_rule_id_idx" ON "project_permits"("permit_rule_id");

-- CreateIndex
CREATE UNIQUE INDEX "project_permits_project_id_permit_id_key" ON "project_permits"("project_id", "permit_id");

-- CreateIndex
CREATE INDEX "permit_status_history_project_permit_id_changed_at_idx" ON "permit_status_history"("project_permit_id", "changed_at");

-- AddForeignKey
ALTER TABLE "permit_rules" ADD CONSTRAINT "permit_rules_permit_id_fkey" FOREIGN KEY ("permit_id") REFERENCES "permits"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "permit_rules" ADD CONSTRAINT "permit_rules_city_id_fkey" FOREIGN KEY ("city_id") REFERENCES "cities"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "permit_dependencies" ADD CONSTRAINT "permit_dependencies_permit_rule_id_fkey" FOREIGN KEY ("permit_rule_id") REFERENCES "permit_rules"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "permit_dependencies" ADD CONSTRAINT "permit_dependencies_prerequisite_permit_id_fkey" FOREIGN KEY ("prerequisite_permit_id") REFERENCES "permits"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "store_projects" ADD CONSTRAINT "store_projects_city_id_fkey" FOREIGN KEY ("city_id") REFERENCES "cities"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_permits" ADD CONSTRAINT "project_permits_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "store_projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_permits" ADD CONSTRAINT "project_permits_permit_id_fkey" FOREIGN KEY ("permit_id") REFERENCES "permits"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_permits" ADD CONSTRAINT "project_permits_permit_rule_id_fkey" FOREIGN KEY ("permit_rule_id") REFERENCES "permit_rules"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "permit_status_history" ADD CONSTRAINT "permit_status_history_project_permit_id_fkey" FOREIGN KEY ("project_permit_id") REFERENCES "project_permits"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- Hand-written integrity constraints (not expressible in Prisma schema)
-- ---------------------------------------------------------------------------

-- At most ONE active rule per (permit, city scope). Shared rules (city_id NULL)
-- are treated as their own scope via COALESCE so NULLs do not bypass uniqueness.
CREATE UNIQUE INDEX "permit_rules_one_active_per_scope"
  ON "permit_rules" ("permit_id", COALESCE("city_id"::text, 'SHARED'))
  WHERE "is_active";

-- Rule versions are unique within a (permit, city scope).
CREATE UNIQUE INDEX "permit_rules_version_per_scope"
  ON "permit_rules" ("permit_id", COALESCE("city_id"::text, 'SHARED'), "rule_version");

ALTER TABLE "permit_rules"
  ADD CONSTRAINT "permit_rules_lead_time_positive" CHECK ("lead_time_days" > 0),
  ADD CONSTRAINT "permit_rules_version_positive" CHECK ("rule_version" >= 1);

-- A rule cannot list its own permit as a prerequisite (longer cycles are
-- detected by the application's DAG validation).
CREATE OR REPLACE FUNCTION permit_dependency_no_self_loop() RETURNS trigger AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM "permit_rules" r WHERE r."id" = NEW."permit_rule_id" AND r."permit_id" = NEW."prerequisite_permit_id") THEN
    RAISE EXCEPTION 'A permit rule cannot depend on its own permit';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "permit_dependencies_no_self_loop"
  BEFORE INSERT OR UPDATE ON "permit_dependencies"
  FOR EACH ROW EXECUTE FUNCTION permit_dependency_no_self_loop();

ALTER TABLE "store_projects"
  ADD CONSTRAINT "store_projects_area_positive" CHECK ("area_sq_ft" > 0),
  ADD CONSTRAINT "store_projects_seating_non_negative" CHECK ("seating_capacity" >= 0),
  ADD CONSTRAINT "store_projects_opening_after_start"
    CHECK ("planned_opening_date" IS NULL OR "planned_opening_date" >= "project_start_date");

ALTER TABLE "project_permits"
  ADD CONSTRAINT "project_permits_lead_time_positive" CHECK ("lead_time_days" > 0),
  ADD CONSTRAINT "project_permits_approved_after_filed"
    CHECK ("approved_at" IS NULL OR "filed_at" IS NULL OR "approved_at" >= "filed_at"),
  ADD CONSTRAINT "project_permits_approved_has_date"
    CHECK ("status" <> 'APPROVED' OR "approved_at" IS NOT NULL),
  ADD CONSTRAINT "project_permits_filed_has_date"
    CHECK ("status" NOT IN ('FILED', 'APPROVED', 'REJECTED') OR "filed_at" IS NOT NULL);
