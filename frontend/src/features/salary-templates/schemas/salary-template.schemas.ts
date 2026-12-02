import { z } from "zod";
import {
  calculationTypeSchema,
  componentCategorySchema,
  percentageBasisSchema,
} from "../../salary-components/schemas/salary-component.schemas";

export const salaryTemplateComponentSchema = z.object({
  id: z.string().uuid(),
  componentId: z.string().uuid(),
  componentCode: z.string(),
  componentName: z.string(),
  category: componentCategorySchema,
  calculationType: calculationTypeSchema,
  percentageBasis: percentageBasisSchema.nullable(),
  isProratable: z.boolean(),
  isActive: z.boolean(),
  value: z.string(),
  sortOrder: z.number().int(),
});

export const salaryTemplateSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  description: z.string().nullable(),
  currencyCode: z.string().length(3),
  isActive: z.boolean(),
  components: z.array(salaryTemplateComponentSchema),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const salaryCalculationResultSchema = z.object({
  currencyCode: z.string(),
  currencyPrecision: z.number().int(),
  components: z.array(
    z.object({
      code: z.string(),
      name: z.string(),
      category: componentCategorySchema,
      calculationType: calculationTypeSchema,
      percentageBasis: percentageBasisSchema.nullable(),
      configuredValue: z.string(),
      baseAmount: z.string(),
      calculatedAmount: z.string(),
    }),
  ),
  totals: z.object({
    gross: z.string(),
    deductions: z.string(),
    net: z.string(),
    employerContributions: z.string(),
    ctc: z.string(),
  }),
});

export const salaryTemplateListResponseSchema = z.object({ data: z.array(salaryTemplateSchema) });
export const salaryTemplateResponseSchema = z.object({ data: salaryTemplateSchema });
export const salaryCalculationResponseSchema = z.object({ data: salaryCalculationResultSchema });

export type SalaryTemplateComponent = z.infer<typeof salaryTemplateComponentSchema>;
export type SalaryTemplate = z.infer<typeof salaryTemplateSchema>;
export type SalaryCalculationResult = z.infer<typeof salaryCalculationResultSchema>;

export interface SalaryTemplateDraftItem {
  componentId: string;
  value: string;
  sortOrder: number;
}

export interface SalaryTemplateFilters {
  search?: string;
  currencyCode?: string;
  isActive?: boolean;
}
