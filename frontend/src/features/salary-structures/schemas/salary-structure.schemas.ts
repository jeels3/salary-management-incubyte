import { z } from "zod";
import {
  calculationTypeSchema,
  componentCategorySchema,
  percentageBasisSchema,
} from "../../salary-components/schemas/salary-component.schemas";

export const salaryStructureStatusSchema = z.enum(["ACTIVE", "INVALIDATED"]);

export const salaryStructureComponentSchema = z.object({
  id: z.string().uuid(),
  componentId: z.string().uuid().nullable(),
  componentCode: z.string(),
  componentName: z.string(),
  category: componentCategorySchema,
  calculationType: calculationTypeSchema,
  percentageBasis: percentageBasisSchema.nullable(),
  isProratable: z.boolean(),
  value: z.string(),
  baseAmount: z.string(),
  calculatedAmount: z.string(),
  sortOrder: z.number().int(),
});

export const salaryStructureSchema = z.object({
  id: z.string().uuid(),
  employeeId: z.string().uuid(),
  employmentPeriodId: z.string().uuid(),
  sourceTemplateId: z.string().uuid().nullable(),
  sourceTemplateName: z.string().nullable(),
  currencyCode: z.string().length(3),
  currencyPrecision: z.number().int(),
  effectiveFrom: z.string(),
  effectiveTo: z.string().nullable(),
  status: salaryStructureStatusSchema,
  components: z.array(salaryStructureComponentSchema),
  totals: z.object({
    gross: z.string(),
    deductions: z.string(),
    net: z.string(),
    employerContributions: z.string(),
    ctc: z.string(),
  }),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const salaryStructureListResponseSchema = z.object({ data: z.array(salaryStructureSchema) });
export const salaryStructureResponseSchema = z.object({ data: salaryStructureSchema });
export const nullableSalaryStructureResponseSchema = z.object({
  data: salaryStructureSchema.nullable(),
});

export type SalaryStructure = z.infer<typeof salaryStructureSchema>;
export type SalaryStructureStatus = z.infer<typeof salaryStructureStatusSchema>;
