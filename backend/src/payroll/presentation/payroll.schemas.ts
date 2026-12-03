import { z } from "zod";

export const payrollIdParamSchema = z.object({
  id: z.string().uuid(),
});

export const employeeNextSalaryParamSchema = z.object({
  employeeId: z.string().uuid(),
});

export const generatePayrollBodySchema = z.object({
  periodYear: z.number().int().min(2000).max(2100),
  periodMonth: z.number().int().min(1).max(12),
  paydayDay: z.number().int(),
  employeeIds: z.array(z.string().uuid()).min(1).optional(),
});

export const bulkFinalizePayrollBodySchema = z.object({
  periodYear: z.number().int().min(2000).max(2100),
  periodMonth: z.number().int().min(1).max(12),
  employeeIds: z.array(z.string().uuid()).min(1).optional(),
});

export const updatePayrollDraftBodySchema = z.object({
  paydayDay: z.number().int(),
});

export const listPayrollQuerySchema = z.object({
  periodYear: z.coerce.number().int().min(2000).max(2100).optional(),
  periodMonth: z.coerce.number().int().min(1).max(12).optional(),
  status: z.enum(["DRAFT", "FINALIZED"]).optional(),
  employeeId: z.string().uuid().optional(),
  country: z.string().trim().min(1).max(80).optional(),
  department: z.string().trim().min(1).max(100).optional(),
  search: z.string().trim().min(1).max(150).optional(),
  page: z.coerce.number().int().min(1).optional(),
  pageSize: z.coerce.number().int().min(1).max(100).optional(),
});
