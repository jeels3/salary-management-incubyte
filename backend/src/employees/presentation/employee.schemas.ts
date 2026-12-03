import { z } from "zod";

const employmentTypeSchema = z.enum(["FULL_TIME", "PART_TIME", "CONTRACT"]);
const employeeStatusSchema = z.enum(["ACTIVE", "INACTIVE"]);
const sortBySchema = z.enum(["employeeCode", "fullName", "country", "department", "status", "createdAt"]);
const sortOrderSchema = z.enum(["asc", "desc"]);

export const employeeIdParamsSchema = z.strictObject({
  id: z.string().uuid(),
});

export const createEmployeeSchema = z.strictObject({
  employeeCode: z.string().trim().min(1).max(32),
  email: z.string().trim().email().max(255),
  fullName: z.string().trim().min(1).max(150),
  country: z.string().trim().min(1).max(80),
  department: z.string().trim().min(1).max(100),
  jobTitle: z.string().trim().min(1).max(120),
  employmentType: employmentTypeSchema,
  joiningDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

export const updateEmployeeSchema = z.strictObject({
  employeeCode: z.string().trim().min(1).max(32).optional(),
  email: z.string().trim().email().max(255).optional(),
  fullName: z.string().trim().min(1).max(150).optional(),
  country: z.string().trim().min(1).max(80).optional(),
  department: z.string().trim().min(1).max(100).optional(),
  jobTitle: z.string().trim().min(1).max(120).optional(),
  employmentType: employmentTypeSchema.optional(),
}).refine((data) => Object.keys(data).length > 0, {
  message: "At least one field must be provided",
});

export const deactivateEmployeeSchema = z.strictObject({
  lastWorkingDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

export const reactivateEmployeeSchema = z.strictObject({
  joiningDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

export const listEmployeesQuerySchema = z.strictObject({
  search: z.string().trim().min(1).optional(),
  country: z.string().trim().min(1).optional(),
  department: z.string().trim().min(1).optional(),
  employmentType: employmentTypeSchema.optional(),
  status: employeeStatusSchema.optional(),
  sortBy: sortBySchema.default("createdAt"),
  sortOrder: sortOrderSchema.default("desc"),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});
