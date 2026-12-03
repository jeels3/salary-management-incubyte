import { z } from "zod";

export const salaryTemplateIdParamsSchema = z.strictObject({
  id: z.string().uuid(),
});

export const templateComponentItemSchema = z.strictObject({
  componentId: z.string().uuid(),
  value: z.union([z.string(), z.number()]).optional(),
  sortOrder: z.number().int().min(0).optional(),
});

export const createSalaryTemplateSchema = z.strictObject({
  name: z.string().trim().min(1).max(120),
  description: z.string().nullable().optional(),
  currencyCode: z.string().trim().length(3),
  isActive: z.boolean().optional(),
  components: z.array(templateComponentItemSchema).min(1),
});

export const updateSalaryTemplateSchema = z.strictObject({
  name: z.string().trim().min(1).max(120).optional(),
  description: z.string().nullable().optional(),
  currencyCode: z.string().trim().length(3).optional(),
  isActive: z.boolean().optional(),
  components: z.array(templateComponentItemSchema).min(1).optional(),
}).refine((data) => Object.keys(data).length > 0, {
  message: "At least one field must be provided",
});

export const previewSalaryTemplateSchema = z.strictObject({
  currencyCode: z.string().trim().length(3),
  components: z.array(templateComponentItemSchema).min(1),
});

export const listSalaryTemplatesQuerySchema = z.strictObject({
  search: z.string().trim().min(1).optional(),
  currencyCode: z.string().trim().length(3).optional(),
  isActive: z.enum(["true", "false"]).transform((value) => value === "true").optional(),
});
