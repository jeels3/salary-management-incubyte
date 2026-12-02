import { z } from "zod";

const categorySchema = z.enum(["EARNING", "DEDUCTION", "EMPLOYER_CONTRIBUTION"]);
const calculationTypeSchema = z.enum(["FIXED", "PERCENTAGE"]);
const percentageBasisSchema = z.enum(["BASIC", "GROSS"]);

export const salaryComponentIdParamsSchema = z.strictObject({
  id: z.string().uuid(),
});

export const createSalaryComponentSchema = z.strictObject({
  code: z.string().trim().min(1).max(64),
  name: z.string().trim().min(1).max(120),
  description: z.string().nullable().optional(),
  category: categorySchema,
  calculationType: calculationTypeSchema,
  percentageBasis: percentageBasisSchema.nullable().optional(),
  defaultValue: z.union([z.string(), z.number()]),
  defaultCurrencyCode: z.string().trim().length(3).nullable().optional(),
  isProratable: z.boolean().optional(),
  isActive: z.boolean().optional(),
});

export const updateSalaryComponentSchema = z.strictObject({
  code: z.string().trim().min(1).max(64).optional(),
  name: z.string().trim().min(1).max(120).optional(),
  description: z.string().nullable().optional(),
  category: categorySchema.optional(),
  calculationType: calculationTypeSchema.optional(),
  percentageBasis: percentageBasisSchema.nullable().optional(),
  defaultValue: z.union([z.string(), z.number()]).optional(),
  defaultCurrencyCode: z.string().trim().length(3).nullable().optional(),
  isProratable: z.boolean().optional(),
  isActive: z.boolean().optional(),
}).refine((data) => Object.keys(data).length > 0, {
  message: "At least one field must be provided",
});

export const listCurrenciesQuerySchema = z.strictObject({
  includeInactive: z.enum(["true", "false"]).transform((value) => value === "true").optional(),
});

export const listSalaryComponentsQuerySchema = z.strictObject({
  search: z.string().trim().min(1).optional(),
  category: categorySchema.optional(),
  calculationType: calculationTypeSchema.optional(),
  isActive: z.enum(["true", "false"]).transform((value) => value === "true").optional(),
});
