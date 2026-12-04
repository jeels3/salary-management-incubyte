import { z } from "zod";

export const payrollIdParamSchema = z.object({
  id: z.string().uuid(),
});

export const payrollRunIdParamSchema = z.object({
  runId: z.string().uuid(),
});

export const listPayrollRunsQuerySchema = z.object({
  periodYear: z.coerce.number().int().min(2000).max(2100).optional(),
  periodMonth: z.coerce.number().int().min(1).max(12).optional(),
  status: z.enum(["QUEUED", "RUNNING", "COMPLETED", "FAILED"]).optional(),
  page: z.coerce.number().int().min(1).optional(),
  pageSize: z.coerce.number().int().min(1).max(100).optional(),
});

export const employeeNextSalaryParamSchema = z.object({
  employeeId: z.string().uuid(),
});

export const employeeSalarySlipParamSchema = z.object({
  employeeId: z.string().uuid(),
  periodYear: z.coerce.number().int().min(2000).max(2100),
  periodMonth: z.coerce.number().int().min(1).max(12),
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

export const unpaidLeaveEmployeeParamSchema = z.object({
  employeeId: z.string().uuid(),
});

export const unpaidLeaveEntryParamSchema = z.object({
  employeeId: z.string().uuid(),
  leaveDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

export const recordUnpaidLeaveDatesBodySchema = z.object({
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  leavePortion: z.union([z.literal("0.5"), z.literal("1"), z.literal(0.5), z.literal(1)]).optional(),
  reason: z.string().trim().max(255).nullable().optional(),
});

export const listUnpaidLeaveQuerySchema = z.object({
  periodYear: z.coerce.number().int().min(2000).max(2100).optional(),
  periodMonth: z.coerce.number().int().min(1).max(12).optional(),
  employeeId: z.string().uuid().optional(),
  search: z.string().trim().min(1).max(150).optional(),
  page: z.coerce.number().int().min(1).optional(),
  pageSize: z.coerce.number().int().min(1).max(100).optional(),
});
