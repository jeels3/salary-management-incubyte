import { z } from "zod";

export const payrollStatusSchema = z.enum(["DRAFT", "FINALIZED"]);

export const payrollComponentSchema = z.object({
  id: z.string().uuid(),
  componentCode: z.string(),
  componentName: z.string(),
  category: z.enum(["EARNING", "DEDUCTION", "EMPLOYER_CONTRIBUTION"]),
  calculationType: z.enum(["FIXED", "PERCENTAGE"]),
  percentageBasis: z.enum(["BASIC", "GROSS"]).nullable(),
  isProratable: z.boolean(),
  configuredValue: z.string(),
  baseAmount: z.string(),
  calculatedAmount: z.string(),
  calculatedAmountUsd: z.string().nullable(),
  sortOrder: z.number().int(),
});

export const payrollRecordSummarySchema = z.object({
  id: z.string().uuid(),
  employeeId: z.string().uuid(),
  employmentPeriodId: z.string().uuid(),
  salaryStructureId: z.string().uuid(),
  fxRateId: z.string().uuid().nullable(),
  periodYear: z.number().int(),
  periodMonth: z.number().int(),
  paydayDay: z.number().int(),
  paydayDate: z.string(),
  status: payrollStatusSchema,
  employeeCodeSnapshot: z.string(),
  employeeNameSnapshot: z.string(),
  countrySnapshot: z.string(),
  departmentSnapshot: z.string(),
  jobTitleSnapshot: z.string(),
  employmentTypeSnapshot: z.enum(["FULL_TIME", "PART_TIME", "CONTRACT"]),
  eligibleDays: z.number().int(),
  calendarDaysInMonth: z.number().int(),
  currencyCode: z.string().length(3),
  appliedFxRate: z.string().nullable(),
  grossAmount: z.string(),
  deductionsAmount: z.string(),
  netAmount: z.string(),
  employerContributionsAmount: z.string(),
  ctcAmount: z.string(),
  grossUsd: z.string().nullable(),
  deductionsUsd: z.string().nullable(),
  netUsd: z.string().nullable(),
  employerContributionsUsd: z.string().nullable(),
  ctcUsd: z.string().nullable(),
  calculatedAt: z.string(),
  finalizedAt: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const payrollRecordSchema = payrollRecordSummarySchema.extend({
  components: z.array(payrollComponentSchema),
});

export const nextSalaryComponentSchema = z.object({
  componentCode: z.string(),
  componentName: z.string(),
  category: z.enum(["EARNING", "DEDUCTION", "EMPLOYER_CONTRIBUTION"]),
  calculationType: z.enum(["FIXED", "PERCENTAGE"]),
  percentageBasis: z.enum(["BASIC", "GROSS"]).nullable(),
  isProratable: z.boolean(),
  configuredValue: z.string(),
  baseAmount: z.string(),
  calculatedAmount: z.string(),
  calculatedAmountUsd: z.string().nullable(),
  sortOrder: z.number().int(),
});

export const employeeNextSalarySchema = z.object({
  availability: z.enum(["SCHEDULED", "PROJECTED", "UNAVAILABLE"]),
  source: z.enum(["PAYROLL_RECORD", "PROJECTED"]).nullable(),
  payrollRecordId: z.string().uuid().nullable(),
  payrollStatus: payrollStatusSchema.nullable(),
  periodYear: z.number().int().nullable(),
  periodMonth: z.number().int().nullable(),
  paydayDate: z.string().nullable(),
  paydayWindowStart: z.string().nullable(),
  paydayWindowEnd: z.string().nullable(),
  eligibleDays: z.number().int().nullable(),
  calendarDaysInMonth: z.number().int().nullable(),
  currencyCode: z.string().length(3).nullable(),
  appliedFxRate: z.string().nullable(),
  grossAmount: z.string().nullable(),
  deductionsAmount: z.string().nullable(),
  netAmount: z.string().nullable(),
  employerContributionsAmount: z.string().nullable(),
  ctcAmount: z.string().nullable(),
  grossUsd: z.string().nullable(),
  deductionsUsd: z.string().nullable(),
  netUsd: z.string().nullable(),
  employerContributionsUsd: z.string().nullable(),
  ctcUsd: z.string().nullable(),
  components: z.array(nextSalaryComponentSchema),
  reason: z
    .enum([
      "INACTIVE_EMPLOYEE",
      "NO_ACTIVE_SALARY_STRUCTURE",
      "NOT_ELIGIBLE",
      "DEDUCTIONS_EXCEED_GROSS",
    ])
    .nullable(),
});

export const employeeNextSalaryResponseSchema = z.object({
  data: employeeNextSalarySchema,
});

export const listPayrollResponseSchema = z.object({
  data: z.object({
    items: z.array(payrollRecordSummarySchema),
    total: z.number().int(),
    draftCount: z.number().int(),
    finalizedCount: z.number().int(),
    page: z.number().int(),
    pageSize: z.number().int(),
  }),
});

export const payrollRecordResponseSchema = z.object({
  data: payrollRecordSchema,
});

export const generatePayrollResponseSchema = z.object({
  data: z.object({
    periodYear: z.number().int(),
    periodMonth: z.number().int(),
    paydayDay: z.number().int(),
    paydayDate: z.string(),
    createdCount: z.number().int(),
    recalculatedCount: z.number().int(),
    skippedCount: z.number().int(),
    records: z.array(payrollRecordSummarySchema),
    skipped: z.array(
      z.object({
        employeeId: z.string().uuid(),
        employeeCode: z.string(),
        reason: z.string(),
      }),
    ),
  }),
});

export const bulkFinalizeResponseSchema = z.object({
  data: z.object({
    periodYear: z.number().int(),
    periodMonth: z.number().int(),
    finalizedCount: z.number().int(),
    alreadyFinalizedCount: z.number().int(),
    records: z.array(payrollRecordSummarySchema),
  }),
});

export const generatePayrollFormSchema = z.object({
  periodYear: z.number().int().min(2000, "Enter a year from 2000 onward.").max(2100, "Enter a valid year."),
  periodMonth: z.number().int().min(1, "Select a month.").max(12, "Select a month."),
  paydayDay: z
    .number()
    .int("Payday must be a whole number between 1 and 28.")
    .min(1, "Payday must be between 1 and 28.")
    .max(28, "Payday must be between 1 and 28."),
});

export const paydayUpdateFormSchema = z.object({
  paydayDay: z
    .number()
    .int("Payday must be a whole number between 1 and 28.")
    .min(1, "Payday must be between 1 and 28.")
    .max(28, "Payday must be between 1 and 28."),
});

export type PayrollStatus = z.infer<typeof payrollStatusSchema>;
export type PayrollComponent = z.infer<typeof payrollComponentSchema>;
export type PayrollRecordSummary = z.infer<typeof payrollRecordSummarySchema>;
export type PayrollRecord = z.infer<typeof payrollRecordSchema>;
export type NextSalaryComponent = z.infer<typeof nextSalaryComponentSchema>;
export type EmployeeNextSalary = z.infer<typeof employeeNextSalarySchema>;
export type GeneratePayrollResult = z.infer<typeof generatePayrollResponseSchema>["data"];
export type ListPayrollResult = z.infer<typeof listPayrollResponseSchema>["data"];

export function formatMoneyDisplay(value: string, decimals = 2): string {
  const trimmed = value.trim();
  const [whole, fraction = ""] = trimmed.split(".");
  if (decimals <= 0) {
    return whole;
  }
  const normalizedFrac = fraction.replace(/0+$/, "");
  const targetDecimals = Math.max(decimals, normalizedFrac.length);
  return `${whole}.${normalizedFrac.padEnd(targetDecimals, "0")}`;
}
