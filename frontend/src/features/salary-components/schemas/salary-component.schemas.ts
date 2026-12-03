import { z } from "zod";

export const componentCategorySchema = z.enum(["EARNING", "DEDUCTION", "EMPLOYER_CONTRIBUTION"]);
export const calculationTypeSchema = z.enum(["FIXED", "PERCENTAGE"]);
export const percentageBasisSchema = z.enum(["BASIC", "GROSS"]);

export const currencySchema = z.object({
  code: z.string().length(3),
  name: z.string(),
  decimalPrecision: z.number().int(),
  isActive: z.boolean(),
});

export const salaryComponentSchema = z.object({
  id: z.string().uuid(),
  code: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  category: componentCategorySchema,
  calculationType: calculationTypeSchema,
  percentageBasis: percentageBasisSchema.nullable(),
  defaultValue: z.string(),
  defaultCurrencyCode: z.string().nullable(),
  isProratable: z.boolean(),
  isActive: z.boolean(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const currencyListResponseSchema = z.object({ data: z.array(currencySchema) });
export const salaryComponentListResponseSchema = z.object({ data: z.array(salaryComponentSchema) });
export const salaryComponentResponseSchema = z.object({ data: salaryComponentSchema });

const nonNegativeDecimalPattern = /^\d+(?:\.\d{1,4})?$/;

export const salaryComponentFormSchema = z
  .object({
    code: z.string().trim().min(1, "Enter a component code.").max(64, "Use 64 characters or fewer."),
    name: z.string().trim().min(1, "Enter a component name.").max(120, "Use 120 characters or fewer."),
    description: z.string().trim().optional(),
    category: componentCategorySchema,
    calculationType: calculationTypeSchema,
    percentageBasis: percentageBasisSchema.nullable(),
    defaultValue: z
      .string()
      .trim()
      .min(1, "Enter a default value.")
      .refine((v) => nonNegativeDecimalPattern.test(v), "Enter a non-negative number (up to 4 decimals)."),
    defaultCurrencyCode: z.string().trim().nullable(),
    isProratable: z.boolean(),
    isActive: z.boolean(),
  })
  .superRefine((data, ctx) => {
    const normalizedCode = data.code.trim().toUpperCase();
    if (data.calculationType === "FIXED") {
      if (!data.defaultCurrencyCode || data.defaultCurrencyCode.length !== 3) {
        ctx.addIssue({
          code: "custom",
          path: ["defaultCurrencyCode"],
          message: "Select a default currency for fixed components.",
        });
      }
    } else {
      if (data.percentageBasis !== "BASIC" && data.percentageBasis !== "GROSS") {
        ctx.addIssue({
          code: "custom",
          path: ["percentageBasis"],
          message: "Select BASIC or GROSS as the percentage basis.",
        });
      }
      if (data.category === "EARNING" && data.percentageBasis === "GROSS") {
        ctx.addIssue({
          code: "custom",
          path: ["percentageBasis"],
          message: "Percentage earnings can use BASIC basis only.",
        });
      }
    }
    if (normalizedCode === "BASIC") {
      if (data.category !== "EARNING" || data.calculationType !== "FIXED" || Number(data.defaultValue) <= 0 || !data.isActive) {
        ctx.addIssue({
          code: "custom",
          path: ["defaultValue"],
          message: "BASIC must be an active, positive fixed earning.",
        });
      }
    }
  });

export type ComponentCategory = z.infer<typeof componentCategorySchema>;
export type CalculationType = z.infer<typeof calculationTypeSchema>;
export type PercentageBasis = z.infer<typeof percentageBasisSchema>;
export type Currency = z.infer<typeof currencySchema>;
export type SalaryComponent = z.infer<typeof salaryComponentSchema>;
export type SalaryComponentFormValues = z.infer<typeof salaryComponentFormSchema>;

export interface SalaryComponentFilters {
  search?: string;
  category?: ComponentCategory;
  calculationType?: CalculationType;
  isActive?: boolean;
}
