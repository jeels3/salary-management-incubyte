import { createApiClient } from "../../../shared/api/api-client";
import {
  bulkFinalizeResponseSchema,
  deleteUnpaidLeaveResponseSchema,
  employeeNextSalaryResponseSchema,
  generatePayrollResponseSchema,
  listPayrollResponseSchema,
  listUnpaidLeaveEntriesResponseSchema,
  listUnpaidLeaveResponseSchema,
  payrollRecordResponseSchema,
  unpaidLeaveEntriesResponseSchema,
  type PayrollStatus,
} from "../schemas/payroll.schemas";

export class PayrollApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "PayrollApiError";
  }
}

const errorMessages: Record<string, string> = {
  INVALID_PAYROLL_PERIOD: "Enter a valid payroll year and month.",
  INVALID_PAYDAY: "Payday must be between 1 and 28.",
  PAYROLL_NOT_FOUND: "This payroll record could not be found.",
  UNPAID_LEAVE_NOT_FOUND: "This unpaid leave record could not be found.",
  PAYROLL_ALREADY_FINALIZED: "Finalized payroll records are locked and cannot be modified.",
  EMPLOYEE_NOT_ELIGIBLE: "This employee has no eligible employment days in that month.",
  NO_ACTIVE_SALARY_STRUCTURE: "This employee has no active salary structure for that period.",
  INVALID_UNPAID_LEAVE_DAYS: "Unpaid leave days must be in 0.5-day increments and cannot exceed eligible days.",
  DEDUCTIONS_EXCEED_GROSS: "Total deductions exceed gross salary for this period.",
  INVALID_REQUEST: "Please check the entered values and try again.",
  INVALID_SESSION: "Your session has expired. Please sign in again.",
};

export function payrollErrorMessage(error: unknown): string {
  return error instanceof PayrollApiError ? error.message : "Something went wrong. Please try again.";
}

export interface PayrollFilters {
  periodYear?: number;
  periodMonth?: number;
  status?: PayrollStatus;
  employeeId?: string;
  search?: string;
  page?: number;
  pageSize?: number;
}

export interface UnpaidLeaveFilters {
  periodYear?: number;
  periodMonth?: number;
  employeeId?: string;
  search?: string;
  page?: number;
  pageSize?: number;
}

export function createPayrollApi(fetchRequest: typeof fetch = fetch) {
  const request = createApiClient({
    fetchRequest,
    errorMessages,
    createError: (status, code, message) => new PayrollApiError(status, code, message),
    networkErrorMessage: "Unable to reach the server. Please try again.",
  });

  return {
    async list(filters: PayrollFilters = {}) {
      const params = new URLSearchParams();
      if (filters.periodYear !== undefined) {
        params.set("periodYear", String(filters.periodYear));
      }
      if (filters.periodMonth !== undefined) {
        params.set("periodMonth", String(filters.periodMonth));
      }
      if (filters.status) {
        params.set("status", filters.status);
      }
      if (filters.employeeId) {
        params.set("employeeId", filters.employeeId);
      }
      if (filters.search?.trim()) {
        params.set("search", filters.search.trim());
      }
      if (filters.page !== undefined) {
        params.set("page", String(filters.page));
      }
      if (filters.pageSize !== undefined) {
        params.set("pageSize", String(filters.pageSize));
      }
      const qs = params.toString();
      const body = await request(`/api/payroll${qs ? `?${qs}` : ""}`, listPayrollResponseSchema);
      return body.data;
    },

    async getById(id: string) {
      const body = await request(`/api/payroll/${encodeURIComponent(id)}`, payrollRecordResponseSchema);
      return body.data;
    },

    async generate(input: { periodYear: number; periodMonth: number; paydayDay: number }) {
      const body = await request("/api/payroll/generate", generatePayrollResponseSchema, {
        method: "POST",
        body: JSON.stringify(input),
      });
      return body.data;
    },

    async recalculate(id: string) {
      const body = await request(
        `/api/payroll/${encodeURIComponent(id)}/recalculate`,
        payrollRecordResponseSchema,
        { method: "POST" },
      );
      return body.data;
    },

    async updatePayday(id: string, paydayDay: number) {
      const body = await request(
        `/api/payroll/${encodeURIComponent(id)}`,
        payrollRecordResponseSchema,
        {
          method: "PATCH",
          body: JSON.stringify({ paydayDay }),
        },
      );
      return body.data;
    },

    async finalize(id: string) {
      const body = await request(
        `/api/payroll/${encodeURIComponent(id)}/finalize`,
        payrollRecordResponseSchema,
        { method: "POST" },
      );
      return body.data;
    },

    async finalizePeriod(input: { periodYear: number; periodMonth: number }) {
      const body = await request("/api/payroll/finalize", bulkFinalizeResponseSchema, {
        method: "POST",
        body: JSON.stringify(input),
      });
      return body.data;
    },

    async getNextByEmployee(employeeId: string) {
      const body = await request(
        `/api/employees/${encodeURIComponent(employeeId)}/next-salary`,
        employeeNextSalaryResponseSchema,
      );
      return body.data;
    },

    async listUnpaidLeaves(filters: UnpaidLeaveFilters = {}) {
      const params = new URLSearchParams();
      if (filters.periodYear !== undefined) {
        params.set("periodYear", String(filters.periodYear));
      }
      if (filters.periodMonth !== undefined) {
        params.set("periodMonth", String(filters.periodMonth));
      }
      if (filters.employeeId) {
        params.set("employeeId", filters.employeeId);
      }
      if (filters.search?.trim()) {
        params.set("search", filters.search.trim());
      }
      if (filters.page !== undefined) {
        params.set("page", String(filters.page));
      }
      if (filters.pageSize !== undefined) {
        params.set("pageSize", String(filters.pageSize));
      }
      const qs = params.toString();
      const body = await request(`/api/unpaid-leaves${qs ? `?${qs}` : ""}`, listUnpaidLeaveResponseSchema);
      return body.data;
    },

    async listUnpaidLeaveEntries(filters: UnpaidLeaveFilters = {}) {
      const params = new URLSearchParams();
      if (filters.periodYear !== undefined) {
        params.set("periodYear", String(filters.periodYear));
      }
      if (filters.periodMonth !== undefined) {
        params.set("periodMonth", String(filters.periodMonth));
      }
      if (filters.employeeId) {
        params.set("employeeId", filters.employeeId);
      }
      if (filters.search?.trim()) {
        params.set("search", filters.search.trim());
      }
      if (filters.page !== undefined) {
        params.set("page", String(filters.page));
      }
      if (filters.pageSize !== undefined) {
        params.set("pageSize", String(filters.pageSize));
      }
      const qs = params.toString();
      const body = await request(`/api/unpaid-leave-entries${qs ? `?${qs}` : ""}`, listUnpaidLeaveEntriesResponseSchema);
      return body.data;
    },

    async recordUnpaidLeaveDates(input: {
      employeeId: string;
      startDate: string;
      endDate?: string;
      leavePortion?: "1" | "0.5";
      reason?: string | null;
    }) {
      const body = await request(
        `/api/employees/${encodeURIComponent(input.employeeId)}/unpaid-leaves`,
        unpaidLeaveEntriesResponseSchema,
        {
          method: "POST",
          body: JSON.stringify({
            startDate: input.startDate,
            ...(input.endDate ? { endDate: input.endDate } : {}),
            ...(input.leavePortion ? { leavePortion: input.leavePortion } : {}),
            reason: input.reason ?? null,
          }),
        },
      );
      return body.data;
    },

    async deleteUnpaidLeaveEntry(employeeId: string, leaveDate: string) {
      const body = await request(
        `/api/employees/${encodeURIComponent(employeeId)}/unpaid-leave-entries/${encodeURIComponent(leaveDate)}`,
        deleteUnpaidLeaveResponseSchema,
        { method: "DELETE" },
      );
      return body.data;
    },
  };
}

export type PayrollApi = ReturnType<typeof createPayrollApi>;
