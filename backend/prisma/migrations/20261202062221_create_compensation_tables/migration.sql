-- CreateEnum
CREATE TYPE "EmploymentType" AS ENUM ('FULL_TIME', 'PART_TIME', 'CONTRACT');

-- CreateEnum
CREATE TYPE "EmployeeStatus" AS ENUM ('ACTIVE', 'INACTIVE');

-- CreateEnum
CREATE TYPE "ComponentCategory" AS ENUM ('EARNING', 'DEDUCTION', 'EMPLOYER_CONTRIBUTION');

-- CreateEnum
CREATE TYPE "CalculationType" AS ENUM ('FIXED', 'PERCENTAGE');

-- CreateEnum
CREATE TYPE "PercentageBasis" AS ENUM ('BASIC', 'GROSS');

-- CreateEnum
CREATE TYPE "SalaryStructureStatus" AS ENUM ('ACTIVE', 'INVALIDATED');

-- CreateEnum
CREATE TYPE "PayrollStatus" AS ENUM ('DRAFT', 'FINALIZED');

-- CreateTable
CREATE TABLE "currencies" (
    "code" VARCHAR(3) NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "decimal_precision" SMALLINT NOT NULL DEFAULT 2,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "currencies_pkey" PRIMARY KEY ("code")
);

-- CreateTable
CREATE TABLE "fx_rates" (
    "id" UUID NOT NULL,
    "currency_code" VARCHAR(3) NOT NULL,
    "rate_per_usd" DECIMAL(18,6) NOT NULL,
    "effective_date" DATE NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "fx_rates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "employees" (
    "id" UUID NOT NULL,
    "employee_code" VARCHAR(32) NOT NULL,
    "email" VARCHAR(255) NOT NULL,
    "full_name" VARCHAR(150) NOT NULL,
    "country" VARCHAR(80) NOT NULL,
    "department" VARCHAR(100) NOT NULL,
    "job_title" VARCHAR(120) NOT NULL,
    "employment_type" "EmploymentType" NOT NULL,
    "status" "EmployeeStatus" NOT NULL DEFAULT 'ACTIVE',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "employees_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "employment_periods" (
    "id" UUID NOT NULL,
    "employee_id" UUID NOT NULL,
    "start_date" DATE NOT NULL,
    "end_date" DATE,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "employment_periods_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "salary_components" (
    "id" UUID NOT NULL,
    "code" VARCHAR(64) NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "description" TEXT,
    "category" "ComponentCategory" NOT NULL,
    "calculation_type" "CalculationType" NOT NULL,
    "percentage_basis" "PercentageBasis",
    "default_value" DECIMAL(18,4) NOT NULL,
    "default_currency_code" VARCHAR(3),
    "is_proratable" BOOLEAN NOT NULL DEFAULT true,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "salary_components_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "salary_templates" (
    "id" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "description" TEXT,
    "currency_code" VARCHAR(3) NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "salary_templates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "salary_template_components" (
    "id" UUID NOT NULL,
    "template_id" UUID NOT NULL,
    "component_id" UUID NOT NULL,
    "value" DECIMAL(18,4) NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "salary_template_components_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "salary_structures" (
    "id" UUID NOT NULL,
    "employee_id" UUID NOT NULL,
    "employment_period_id" UUID NOT NULL,
    "source_template_id" UUID,
    "currency_code" VARCHAR(3) NOT NULL,
    "effective_from" DATE NOT NULL,
    "effective_to" DATE,
    "status" "SalaryStructureStatus" NOT NULL DEFAULT 'ACTIVE',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "salary_structures_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "salary_structure_components" (
    "id" UUID NOT NULL,
    "salary_structure_id" UUID NOT NULL,
    "component_id" UUID,
    "component_code" VARCHAR(64) NOT NULL,
    "component_name" VARCHAR(120) NOT NULL,
    "category" "ComponentCategory" NOT NULL,
    "calculation_type" "CalculationType" NOT NULL,
    "percentage_basis" "PercentageBasis",
    "is_proratable" BOOLEAN NOT NULL,
    "value" DECIMAL(18,4) NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "salary_structure_components_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payroll_records" (
    "id" UUID NOT NULL,
    "employee_id" UUID NOT NULL,
    "employment_period_id" UUID NOT NULL,
    "salary_structure_id" UUID NOT NULL,
    "fx_rate_id" UUID,
    "period_year" SMALLINT NOT NULL,
    "period_month" SMALLINT NOT NULL,
    "payday_day" SMALLINT NOT NULL,
    "payday_date" DATE NOT NULL,
    "status" "PayrollStatus" NOT NULL DEFAULT 'DRAFT',
    "employee_code_snapshot" VARCHAR(32) NOT NULL,
    "employee_name_snapshot" VARCHAR(150) NOT NULL,
    "country_snapshot" VARCHAR(80) NOT NULL,
    "department_snapshot" VARCHAR(100) NOT NULL,
    "job_title_snapshot" VARCHAR(120) NOT NULL,
    "employment_type_snapshot" "EmploymentType" NOT NULL,
    "eligible_days" SMALLINT NOT NULL,
    "calendar_days_in_month" SMALLINT NOT NULL,
    "currency_code" VARCHAR(3) NOT NULL,
    "applied_fx_rate" DECIMAL(18,6),
    "gross_amount" DECIMAL(18,4) NOT NULL,
    "deductions_amount" DECIMAL(18,4) NOT NULL,
    "net_amount" DECIMAL(18,4) NOT NULL,
    "employer_contributions_amount" DECIMAL(18,4) NOT NULL,
    "ctc_amount" DECIMAL(18,4) NOT NULL,
    "gross_usd" DECIMAL(18,4),
    "deductions_usd" DECIMAL(18,4),
    "net_usd" DECIMAL(18,4),
    "employer_contributions_usd" DECIMAL(18,4),
    "ctc_usd" DECIMAL(18,4),
    "calculated_at" TIMESTAMPTZ(3) NOT NULL,
    "finalized_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "payroll_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payroll_record_components" (
    "id" UUID NOT NULL,
    "payroll_record_id" UUID NOT NULL,
    "component_code" VARCHAR(64) NOT NULL,
    "component_name" VARCHAR(120) NOT NULL,
    "category" "ComponentCategory" NOT NULL,
    "calculation_type" "CalculationType" NOT NULL,
    "percentage_basis" "PercentageBasis",
    "is_proratable" BOOLEAN NOT NULL,
    "configured_value" DECIMAL(18,4) NOT NULL,
    "base_amount" DECIMAL(18,4) NOT NULL,
    "calculated_amount" DECIMAL(18,4) NOT NULL,
    "calculated_amount_usd" DECIMAL(18,4),
    "sort_order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "payroll_record_components_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "fx_rates_currency_code_effective_date_idx" ON "fx_rates"("currency_code", "effective_date" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "fx_rates_currency_code_effective_date_key" ON "fx_rates"("currency_code", "effective_date");

-- CreateIndex
CREATE UNIQUE INDEX "employees_employee_code_key" ON "employees"("employee_code");

-- CreateIndex
CREATE UNIQUE INDEX "employees_email_key" ON "employees"("email");

-- CreateIndex
CREATE INDEX "employees_status_country_department_employment_type_idx" ON "employees"("status", "country", "department", "employment_type");

-- CreateIndex
CREATE INDEX "employees_full_name_idx" ON "employees"("full_name");

-- CreateIndex
CREATE INDEX "employment_periods_employee_id_start_date_idx" ON "employment_periods"("employee_id", "start_date" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "salary_components_code_key" ON "salary_components"("code");

-- CreateIndex
CREATE INDEX "salary_components_is_active_category_idx" ON "salary_components"("is_active", "category");

-- CreateIndex
CREATE UNIQUE INDEX "salary_templates_name_key" ON "salary_templates"("name");

-- CreateIndex
CREATE INDEX "salary_templates_is_active_currency_code_idx" ON "salary_templates"("is_active", "currency_code");

-- CreateIndex
CREATE UNIQUE INDEX "salary_template_components_template_id_component_id_key" ON "salary_template_components"("template_id", "component_id");

-- CreateIndex
CREATE INDEX "salary_structures_employee_id_status_effective_from_idx" ON "salary_structures"("employee_id", "status", "effective_from" DESC);

-- CreateIndex
CREATE INDEX "salary_structures_employment_period_id_effective_from_effec_idx" ON "salary_structures"("employment_period_id", "effective_from", "effective_to");

-- CreateIndex
CREATE UNIQUE INDEX "salary_structure_components_salary_structure_id_component_c_key" ON "salary_structure_components"("salary_structure_id", "component_code");

-- CreateIndex
CREATE INDEX "payroll_records_status_period_year_period_month_country_sna_idx" ON "payroll_records"("status", "period_year", "period_month", "country_snapshot", "department_snapshot", "employment_type_snapshot");

-- CreateIndex
CREATE UNIQUE INDEX "payroll_records_employee_id_period_year_period_month_key" ON "payroll_records"("employee_id", "period_year", "period_month");

-- CreateIndex
CREATE INDEX "payroll_record_components_component_code_idx" ON "payroll_record_components"("component_code");

-- CreateIndex
CREATE UNIQUE INDEX "payroll_record_components_payroll_record_id_component_code_key" ON "payroll_record_components"("payroll_record_id", "component_code");

-- AddForeignKey
ALTER TABLE "fx_rates" ADD CONSTRAINT "fx_rates_currency_code_fkey" FOREIGN KEY ("currency_code") REFERENCES "currencies"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employment_periods" ADD CONSTRAINT "employment_periods_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "salary_components" ADD CONSTRAINT "salary_components_default_currency_code_fkey" FOREIGN KEY ("default_currency_code") REFERENCES "currencies"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "salary_templates" ADD CONSTRAINT "salary_templates_currency_code_fkey" FOREIGN KEY ("currency_code") REFERENCES "currencies"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "salary_template_components" ADD CONSTRAINT "salary_template_components_template_id_fkey" FOREIGN KEY ("template_id") REFERENCES "salary_templates"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "salary_template_components" ADD CONSTRAINT "salary_template_components_component_id_fkey" FOREIGN KEY ("component_id") REFERENCES "salary_components"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "salary_structures" ADD CONSTRAINT "salary_structures_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "salary_structures" ADD CONSTRAINT "salary_structures_employment_period_id_fkey" FOREIGN KEY ("employment_period_id") REFERENCES "employment_periods"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "salary_structures" ADD CONSTRAINT "salary_structures_source_template_id_fkey" FOREIGN KEY ("source_template_id") REFERENCES "salary_templates"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "salary_structures" ADD CONSTRAINT "salary_structures_currency_code_fkey" FOREIGN KEY ("currency_code") REFERENCES "currencies"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "salary_structure_components" ADD CONSTRAINT "salary_structure_components_salary_structure_id_fkey" FOREIGN KEY ("salary_structure_id") REFERENCES "salary_structures"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "salary_structure_components" ADD CONSTRAINT "salary_structure_components_component_id_fkey" FOREIGN KEY ("component_id") REFERENCES "salary_components"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payroll_records" ADD CONSTRAINT "payroll_records_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payroll_records" ADD CONSTRAINT "payroll_records_employment_period_id_fkey" FOREIGN KEY ("employment_period_id") REFERENCES "employment_periods"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payroll_records" ADD CONSTRAINT "payroll_records_salary_structure_id_fkey" FOREIGN KEY ("salary_structure_id") REFERENCES "salary_structures"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payroll_records" ADD CONSTRAINT "payroll_records_fx_rate_id_fkey" FOREIGN KEY ("fx_rate_id") REFERENCES "fx_rates"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payroll_records" ADD CONSTRAINT "payroll_records_currency_code_fkey" FOREIGN KEY ("currency_code") REFERENCES "currencies"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payroll_record_components" ADD CONSTRAINT "payroll_record_components_payroll_record_id_fkey" FOREIGN KEY ("payroll_record_id") REFERENCES "payroll_records"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- PostgreSQL extensions for substring search and date-range exclusion constraints
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS btree_gist;

-- Fast substring search across 10,000 employees (NFR-01, AC-01.6)
CREATE INDEX "idx_employees_full_name_trgm" ON "employees" USING gin ("full_name" gin_trgm_ops);
CREATE INDEX "idx_employees_code_trgm" ON "employees" USING gin ("employee_code" gin_trgm_ops);

-- Case-insensitive uniqueness on normalized business identifiers (BR-01, BR-02, BR-08, BR-20)
CREATE UNIQUE INDEX "uq_employees_code_ci" ON "employees" (UPPER("employee_code"));
CREATE UNIQUE INDEX "uq_employees_email_ci" ON "employees" (LOWER("email"));
CREATE UNIQUE INDEX "uq_salary_components_code_ci" ON "salary_components" (UPPER("code"));
CREATE UNIQUE INDEX "uq_salary_templates_name_ci" ON "salary_templates" (LOWER("name"));

-- Domain CHECK constraints
ALTER TABLE "currencies"
  ADD CONSTRAINT "chk_currencies_precision" CHECK ("decimal_precision" BETWEEN 0 AND 4),
  ADD CONSTRAINT "chk_currencies_code_upper" CHECK ("code" = UPPER("code") AND char_length("code") = 3);

ALTER TABLE "fx_rates"
  ADD CONSTRAINT "chk_fx_rates_positive" CHECK ("rate_per_usd" > 0);

ALTER TABLE "employment_periods"
  ADD CONSTRAINT "chk_employment_periods_dates" CHECK ("end_date" IS NULL OR "end_date" >= "start_date");

ALTER TABLE "salary_components"
  ADD CONSTRAINT "chk_components_non_negative" CHECK ("default_value" >= 0),
  ADD CONSTRAINT "chk_components_basis_currency" CHECK (
    ("calculation_type" = 'FIXED' AND "percentage_basis" IS NULL AND "default_currency_code" IS NOT NULL)
    OR ("calculation_type" = 'PERCENTAGE' AND "percentage_basis" IS NOT NULL AND "default_currency_code" IS NULL)
  ),
  ADD CONSTRAINT "chk_components_no_gross_earning" CHECK (
    NOT ("category" = 'EARNING' AND "calculation_type" = 'PERCENTAGE' AND "percentage_basis" = 'GROSS')
  );

ALTER TABLE "salary_template_components"
  ADD CONSTRAINT "chk_template_components_non_negative" CHECK ("value" >= 0);

ALTER TABLE "salary_structures"
  ADD CONSTRAINT "chk_salary_structures_dates" CHECK ("effective_to" IS NULL OR "effective_to" >= "effective_from");

ALTER TABLE "salary_structure_components"
  ADD CONSTRAINT "chk_structure_components_non_negative" CHECK ("value" >= 0);

ALTER TABLE "payroll_records"
  ADD CONSTRAINT "chk_payroll_period_month" CHECK ("period_month" BETWEEN 1 AND 12),
  ADD CONSTRAINT "chk_payroll_payday_day" CHECK ("payday_day" BETWEEN 1 AND 28),
  ADD CONSTRAINT "chk_payroll_days" CHECK ("eligible_days" >= 0 AND "calendar_days_in_month" BETWEEN 28 AND 31 AND "eligible_days" <= "calendar_days_in_month"),
  ADD CONSTRAINT "chk_payroll_net_non_negative" CHECK ("net_amount" >= 0);

ALTER TABLE "payroll_record_components"
  ADD CONSTRAINT "chk_payroll_comp_non_negative" CHECK ("calculated_amount" >= 0);

-- Table-level non-overlapping date ranges (PD-02, PD-10, AC-04.3)
ALTER TABLE "employment_periods"
  ADD CONSTRAINT "excl_employment_periods_no_overlap"
  EXCLUDE USING gist (
    "employee_id" WITH =,
    daterange("start_date", "end_date", '[]') WITH &&
  );

ALTER TABLE "salary_structures"
  ADD CONSTRAINT "excl_salary_structures_no_overlap"
  EXCLUDE USING gist (
    "employee_id" WITH =,
    daterange("effective_from", "effective_to", '[]') WITH &&
  )
  WHERE ("status" <> 'INVALIDATED');
