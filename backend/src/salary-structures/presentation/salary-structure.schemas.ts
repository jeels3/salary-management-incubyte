import { z } from "zod";

export const employeeSalaryParamsSchema = z.strictObject({
  employeeId: z.string().uuid(),
});

export const salaryStructureIdParamsSchema = z.strictObject({
  id: z.string().uuid(),
});

export const structureComponentInputSchema = z.strictObject({
  componentId: z.string().uuid(),
  value: z.union([z.string(), z.number()]).optional(),
  sortOrder: z.number().int().min(0).optional(),
});

export const assignSalaryStructureSchema = z.strictObject({
  sourceTemplateId: z.string().uuid().nullable().optional(),
  currencyCode: z.string().trim().length(3),
  effectiveFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  components: z.array(structureComponentInputSchema).min(1).optional(),
});

export const updateSalaryStructureSchema = z
  .strictObject({
    sourceTemplateId: z.string().uuid().nullable().optional(),
    currencyCode: z.string().trim().length(3).optional(),
    components: z.array(structureComponentInputSchema).min(1).optional(),
  })
  .refine(
    (value) =>
      value.sourceTemplateId !== undefined ||
      value.currencyCode !== undefined ||
      value.components !== undefined,
    { message: "At least one field must be provided for update" },
  );

export const listSalaryStructuresQuerySchema = z.strictObject({
  includeInvalidated: z.enum(["true", "false"]).transform((value) => value === "true").optional(),
});

export const applicableSalaryStructureQuerySchema = z.strictObject({
  asOf: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});
