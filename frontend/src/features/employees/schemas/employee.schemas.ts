import { z } from "zod";

export const employmentTypeSchema = z.enum(["FULL_TIME", "PART_TIME", "CONTRACT"]);
export const employeeStatusSchema = z.enum(["ACTIVE", "INACTIVE"]);
export const employeeSortBySchema = z.enum([
  "employeeCode",
  "fullName",
  "country",
  "department",
  "status",
  "createdAt",
]);
export const sortOrderSchema = z.enum(["asc", "desc"]);

export const employmentPeriodSchema = z.object({
  id: z.string().uuid(),
  startDate: z.string(),
  endDate: z.string().nullable(),
});

export const employeeSchema = z.object({
  id: z.string().uuid(),
  employeeCode: z.string(),
  email: z.string().email(),
  fullName: z.string(),
  country: z.string(),
  department: z.string(),
  jobTitle: z.string(),
  employmentType: employmentTypeSchema,
  status: employeeStatusSchema,
  joiningDate: z.string(),
  lastWorkingDate: z.string().nullable(),
  employmentPeriods: z.array(employmentPeriodSchema),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const paginationSchema = z.object({
  page: z.number().int(),
  pageSize: z.number().int(),
  total: z.number().int(),
  totalPages: z.number().int(),
});

export const employeeResponseSchema = z.object({ data: employeeSchema });
export const employeeListResponseSchema = z.object({
  data: z.object({
    items: z.array(employeeSchema),
    pagination: paginationSchema,
  }),
});

export function isValidIsoCalendarDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!match) {
    return false;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  return (
    parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === day
  );
}

export const isoDateInputSchema = z
  .string()
  .trim()
  .refine(isValidIsoCalendarDate, "Enter a valid date in YYYY-MM-DD format.");

export const createEmployeeFormSchema = z.object({
  employeeCode: z.string().trim().min(1, "Enter an employee ID.").max(32, "Use 32 characters or fewer."),
  email: z.string().trim().min(1, "Enter an email address.").email("Enter a valid email address.").max(255),
  fullName: z.string().trim().min(1, "Enter the employee's full name.").max(150, "Use 150 characters or fewer."),
  country: z.string().trim().min(1, "Enter a country.").max(80, "Use 80 characters or fewer."),
  department: z.string().trim().min(1, "Enter a department.").max(100, "Use 100 characters or fewer."),
  jobTitle: z.string().trim().min(1, "Enter a job title.").max(120, "Use 120 characters or fewer."),
  employmentType: employmentTypeSchema,
  joiningDate: isoDateInputSchema,
});

export const updateEmployeeFormSchema = createEmployeeFormSchema.omit({ joiningDate: true });

export type EmploymentType = z.infer<typeof employmentTypeSchema>;
export type EmployeeStatus = z.infer<typeof employeeStatusSchema>;
export type EmployeeSortBy = z.infer<typeof employeeSortBySchema>;
export type SortOrder = z.infer<typeof sortOrderSchema>;
export type Employee = z.infer<typeof employeeSchema>;
export type PaginationMetadata = z.infer<typeof paginationSchema>;
export type CreateEmployeeFormInput = z.infer<typeof createEmployeeFormSchema>;
export type UpdateEmployeeFormInput = z.infer<typeof updateEmployeeFormSchema>;

export interface EmployeeListFilters {
  search?: string;
  country?: string;
  department?: string;
  employmentType?: EmploymentType;
  status?: EmployeeStatus;
  sortBy: EmployeeSortBy;
  sortOrder: SortOrder;
  page: number;
  pageSize: number;
}
