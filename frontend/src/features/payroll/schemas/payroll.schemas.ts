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
  unpaidLeaveDays: z.string(),
  paidDays: z.string(),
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
  unpaidLeaveDays: z.string().nullable(),
  paidDays: z.string().nullable(),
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
      "INVALID_UNPAID_LEAVE_DAYS",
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

export const payrollRunStatusSchema = z.enum(["QUEUED", "RUNNING", "COMPLETED", "FAILED"]);

export const payrollRunSkippedEntrySchema = z.object({
  employeeId: z.string().uuid(),
  employeeCode: z.string(),
  employeeName: z.string(),
  reason: z.string(),
  detail: z.string(),
});

export const payrollRunSchema = z.object({
  id: z.string().uuid(),
  periodYear: z.number().int(),
  periodMonth: z.number().int(),
  paydayDay: z.number().int(),
  paydayDate: z.string(),
  status: payrollRunStatusSchema,
  requestedEmployeeIds: z.array(z.string().uuid()).nullable(),
  totalEmployees: z.number().int(),
  totalBatches: z.number().int(),
  completedBatches: z.number().int(),
  createdCount: z.number().int(),
  recalculatedCount: z.number().int(),
  skippedCount: z.number().int(),
  skipped: z.array(payrollRunSkippedEntrySchema),
  errorMessage: z.string().nullable(),
  startedAt: z.string().nullable(),
  completedAt: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const payrollRunResponseSchema = z.object({
  data: payrollRunSchema,
});

export const generatePayrollResponseSchema = payrollRunResponseSchema;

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

export const unpaidLeaveRecordSchema = z.object({
  id: z.string().uuid(),
  employeeId: z.string().uuid(),
  employeeCode: z.string(),
  employeeName: z.string(),
  periodYear: z.number().int(),
  periodMonth: z.number().int(),
  unpaidDays: z.string(),
  reason: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const unpaidLeaveResponseSchema = z.object({
  data: unpaidLeaveRecordSchema,
});

export const listUnpaidLeaveResponseSchema = z.object({
  data: z.object({
    items: z.array(unpaidLeaveRecordSchema),
    total: z.number().int(),
    page: z.number().int(),
    pageSize: z.number().int(),
  }),
});

export const unpaidLeaveEntrySchema = z.object({
  id: z.string().uuid(),
  employeeId: z.string().uuid(),
  employeeCode: z.string(),
  employeeName: z.string(),
  leaveDate: z.string(),
  periodYear: z.number().int(),
  periodMonth: z.number().int(),
  leavePortion: z.string(),
  reason: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const unpaidLeaveEntriesResponseSchema = z.object({
  data: z.array(unpaidLeaveEntrySchema),
});

export const listUnpaidLeaveEntriesResponseSchema = z.object({
  data: z.object({
    items: z.array(unpaidLeaveEntrySchema),
    total: z.number().int(),
    page: z.number().int(),
    pageSize: z.number().int(),
  }),
});

export const deleteUnpaidLeaveResponseSchema = z.object({
  data: z.object({
    deleted: z.boolean(),
  }),
});

const isoDatePattern = /^\d{4}-\d{2}-\d{2}$/;

export const recordUnpaidLeaveDatesFormSchema = z
  .object({
    startDate: z.string().regex(isoDatePattern, "Select a valid start date."),
    endDate: z.string().optional(),
    leavePortion: z.enum(["1", "0.5"]),
    reason: z.string().trim().max(255, "Reason cannot exceed 255 characters.").optional(),
  })
  .superRefine((value, ctx) => {
    const end = value.endDate?.trim() || value.startDate;
    if (!isoDatePattern.test(end)) {
      ctx.addIssue({ code: "custom", path: ["endDate"], message: "Select a valid end date." });
      return;
    }
    if (end < value.startDate) {
      ctx.addIssue({ code: "custom", path: ["endDate"], message: "End date cannot precede start date." });
      return;
    }
    if (end !== value.startDate && value.leavePortion === "0.5") {
      ctx.addIssue({
        code: "custom",
        path: ["leavePortion"],
        message: "Half-day leave applies to a single date only.",
      });
    }
  });

export type PayrollStatus = z.infer<typeof payrollStatusSchema>;
export type PayrollComponent = z.infer<typeof payrollComponentSchema>;
export type PayrollRecordSummary = z.infer<typeof payrollRecordSummarySchema>;
export type PayrollRecord = z.infer<typeof payrollRecordSchema>;
export type NextSalaryComponent = z.infer<typeof nextSalaryComponentSchema>;
export type EmployeeNextSalary = z.infer<typeof employeeNextSalarySchema>;
export type GeneratePayrollResult = z.infer<typeof generatePayrollResponseSchema>["data"];
export type PayrollRun = z.infer<typeof payrollRunSchema>;
export type PayrollRunSkippedEntry = z.infer<typeof payrollRunSkippedEntrySchema>;
export type ListPayrollResult = z.infer<typeof listPayrollResponseSchema>["data"];
export type UnpaidLeaveRecord = z.infer<typeof unpaidLeaveRecordSchema>;
export type ListUnpaidLeaveResult = z.infer<typeof listUnpaidLeaveResponseSchema>["data"];
export type UnpaidLeaveEntry = z.infer<typeof unpaidLeaveEntrySchema>;
export type ListUnpaidLeaveEntriesResult = z.infer<typeof listUnpaidLeaveEntriesResponseSchema>["data"];

export const salarySlipLineItemSchema = z.object({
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

export const salarySlipSchema = z.object({
  payrollRecordId: z.string().uuid(),
  slipNumber: z.string(),
  periodYear: z.number().int(),
  periodMonth: z.number().int(),
  periodLabel: z.string(),
  paydayDate: z.string(),
  finalizedAt: z.string(),
  generatedAt: z.string(),
  employee: z.object({
    id: z.string().uuid(),
    employeeCode: z.string(),
    fullName: z.string(),
    country: z.string(),
    department: z.string(),
    jobTitle: z.string(),
    employmentType: z.enum(["FULL_TIME", "PART_TIME", "CONTRACT"]),
  }),
  attendance: z.object({
    calendarDaysInMonth: z.number().int(),
    eligibleDays: z.number().int(),
    unpaidLeaveDays: z.string(),
    paidDays: z.string(),
  }),
  currencyCode: z.string().length(3),
  appliedFxRate: z.string().nullable(),
  earnings: z.array(salarySlipLineItemSchema),
  deductions: z.array(salarySlipLineItemSchema),
  employerContributions: z.array(salarySlipLineItemSchema),
  totals: z.object({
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
  }),
});

export const salarySlipResponseSchema = z.object({
  data: salarySlipSchema,
});

export const salarySlipLookupFormSchema = z.object({
  periodYear: z.number().int("Enter a valid year.").min(2000, "Enter a year from 2000 onward.").max(2100, "Enter a valid year."),
  periodMonth: z.number().int("Select a month.").min(1, "Select a month.").max(12, "Select a month."),
});

export type SalarySlipLineItem = z.infer<typeof salarySlipLineItemSchema>;
export type SalarySlip = z.infer<typeof salarySlipSchema>;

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
