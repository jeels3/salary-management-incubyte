import { z } from "zod";

const nonNegativeDecimalSchema = z
  .string()
  .trim()
  .regex(/^\d+(?:\.\d{1,4})?$/);

export const salaryAnalyticsQuerySchema = z.object({
  metric: z.enum(["gross", "net", "ctc"]).default("gross"),
  periodYear: z.coerce.number().int().min(2000).max(2100).optional(),
  periodMonth: z.coerce.number().int().min(1).max(12).optional(),
  country: z.string().trim().min(1).max(80).optional(),
  department: z.string().trim().min(1).max(100).optional(),
  employmentType: z.enum(["FULL_TIME", "PART_TIME", "CONTRACT"]).optional(),
  employeeStatus: z.enum(["ACTIVE", "INACTIVE"]).optional(),
  minSalaryUsd: nonNegativeDecimalSchema.optional(),
  maxSalaryUsd: nonNegativeDecimalSchema.optional(),
});
