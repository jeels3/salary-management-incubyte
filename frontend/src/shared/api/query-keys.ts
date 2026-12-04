import type { AnalyticsFilters } from "../../features/analytics/api/analytics-api";
import type { EmployeeListFilters } from "../../features/employees/schemas/employee.schemas";
import type { PayrollFilters, UnpaidLeaveFilters } from "../../features/payroll/api/payroll-api";
import type { SalaryComponentFilters } from "../../features/salary-components/schemas/salary-component.schemas";
import type { SalaryTemplateFilters } from "../../features/salary-templates/schemas/salary-template.schemas";

export const currencyKeys = {
  all: ["currencies"] as const,
  list: (includeInactive: boolean) => [...currencyKeys.all, { includeInactive }] as const,
};

export const employeeKeys = {
  all: ["employees"] as const,
  lists: () => [...employeeKeys.all, "list"] as const,
  list: (filters: EmployeeListFilters) => [...employeeKeys.lists(), filters] as const,
  details: () => [...employeeKeys.all, "detail"] as const,
  detail: (id: string) => [...employeeKeys.details(), id] as const,
};

export const salaryComponentKeys = {
  all: ["salary-components"] as const,
  lists: () => [...salaryComponentKeys.all, "list"] as const,
  list: (filters: SalaryComponentFilters) => [...salaryComponentKeys.lists(), filters] as const,
};

export const salaryTemplateKeys = {
  all: ["salary-templates"] as const,
  lists: () => [...salaryTemplateKeys.all, "list"] as const,
  list: (filters: SalaryTemplateFilters) => [...salaryTemplateKeys.lists(), filters] as const,
};

export const salaryStructureKeys = {
  all: ["salary-structures"] as const,
  byEmployee: (employeeId: string, includeInvalidated = true) =>
    [...salaryStructureKeys.all, employeeId, { includeInvalidated }] as const,
};

export const fxRateKeys = {
  all: ["fx-rates"] as const,
  lists: () => [...fxRateKeys.all, "list"] as const,
  list: (filters: { currencyCode?: string; asOf?: string }) =>
    [...fxRateKeys.lists(), filters] as const,
};

export const payrollKeys = {
  all: ["payroll"] as const,
  lists: () => [...payrollKeys.all, "list"] as const,
  list: (filters: PayrollFilters) => [...payrollKeys.lists(), filters] as const,
  details: () => [...payrollKeys.all, "detail"] as const,
  detail: (id: string) => [...payrollKeys.details(), id] as const,
  runs: () => [...payrollKeys.all, "run"] as const,
  run: (runId: string) => [...payrollKeys.runs(), runId] as const,
  nextByEmployee: (employeeId: string) => [...payrollKeys.all, "next", employeeId] as const,
  slips: () => [...payrollKeys.all, "slip"] as const,
  slipByPayrollId: (id: string) => [...payrollKeys.slips(), "by-payroll", id] as const,
  slipByPeriod: (employeeId: string, periodYear: number, periodMonth: number) =>
    [...payrollKeys.slips(), employeeId, periodYear, periodMonth] as const,
  unpaidLeaves: () => [...payrollKeys.all, "unpaid-leaves"] as const,
  unpaidLeaveList: (filters: UnpaidLeaveFilters) =>
    [...payrollKeys.unpaidLeaves(), filters] as const,
};

export const analyticsKeys = {
  all: ["analytics"] as const,
  report: (filters: AnalyticsFilters, navigationKey: string) =>
    [...analyticsKeys.all, filters, navigationKey] as const,
};
