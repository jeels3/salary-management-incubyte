ALTER TABLE "payroll_records"
ADD COLUMN "unpaid_leave_days" DECIMAL(5,1) NOT NULL DEFAULT 0,
ADD COLUMN "paid_days" DECIMAL(5,1);

UPDATE "payroll_records"
SET "paid_days" = "eligible_days"
WHERE "paid_days" IS NULL;

ALTER TABLE "payroll_records"
ALTER COLUMN "paid_days" SET NOT NULL;

CREATE TABLE "unpaid_leave_records" (
    "id" UUID NOT NULL,
    "employee_id" UUID NOT NULL,
    "period_year" SMALLINT NOT NULL,
    "period_month" SMALLINT NOT NULL,
    "unpaid_days" DECIMAL(5,1) NOT NULL,
    "reason" VARCHAR(255),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "unpaid_leave_records_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "unpaid_leave_records_period_year_period_month_idx" ON "unpaid_leave_records"("period_year", "period_month");

CREATE UNIQUE INDEX "unpaid_leave_records_employee_id_period_year_period_month_key" ON "unpaid_leave_records"("employee_id", "period_year", "period_month");

ALTER TABLE "unpaid_leave_records" ADD CONSTRAINT "unpaid_leave_records_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
