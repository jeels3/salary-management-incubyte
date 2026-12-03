CREATE TABLE "unpaid_leave_entries" (
    "id" UUID NOT NULL,
    "employee_id" UUID NOT NULL,
    "leave_date" DATE NOT NULL,
    "period_year" SMALLINT NOT NULL,
    "period_month" SMALLINT NOT NULL,
    "leave_portion" DECIMAL(2,1) NOT NULL,
    "reason" VARCHAR(255),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "unpaid_leave_entries_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "unpaid_leave_entries_employee_id_period_year_period_month_idx" ON "unpaid_leave_entries"("employee_id", "period_year", "period_month");

CREATE INDEX "unpaid_leave_entries_period_year_period_month_idx" ON "unpaid_leave_entries"("period_year", "period_month");

CREATE UNIQUE INDEX "unpaid_leave_entries_employee_id_leave_date_key" ON "unpaid_leave_entries"("employee_id", "leave_date");

ALTER TABLE "unpaid_leave_entries" ADD CONSTRAINT "unpaid_leave_entries_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
