CREATE TYPE "PayrollRunStatus" AS ENUM ('QUEUED', 'RUNNING', 'COMPLETED', 'FAILED');

CREATE TABLE "payroll_runs" (
    "id" UUID NOT NULL,
    "period_year" SMALLINT NOT NULL,
    "period_month" SMALLINT NOT NULL,
    "payday_day" SMALLINT NOT NULL,
    "payday_date" DATE NOT NULL,
    "status" "PayrollRunStatus" NOT NULL DEFAULT 'QUEUED',
    "requested_employee_ids" JSONB,
    "total_employees" INTEGER NOT NULL DEFAULT 0,
    "total_batches" INTEGER NOT NULL DEFAULT 0,
    "completed_batches" INTEGER NOT NULL DEFAULT 0,
    "created_count" INTEGER NOT NULL DEFAULT 0,
    "recalculated_count" INTEGER NOT NULL DEFAULT 0,
    "skipped_count" INTEGER NOT NULL DEFAULT 0,
    "skipped" JSONB NOT NULL DEFAULT '[]'::jsonb,
    "error_message" TEXT,
    "started_at" TIMESTAMPTZ(3),
    "completed_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "payroll_runs_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "payroll_runs_period_year_period_month_created_at_idx"
    ON "payroll_runs"("period_year", "period_month", "created_at" DESC);

CREATE INDEX "payroll_runs_status_idx"
    ON "payroll_runs"("status");

CREATE UNIQUE INDEX "payroll_runs_active_period_uidx"
    ON "payroll_runs"("period_year", "period_month")
    WHERE "status" IN ('QUEUED', 'RUNNING') AND "requested_employee_ids" IS NULL;
