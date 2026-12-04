ALTER TABLE "payroll_runs"
    ADD COLUMN "completed_batch_indexes" JSONB NOT NULL DEFAULT '[]'::jsonb;
