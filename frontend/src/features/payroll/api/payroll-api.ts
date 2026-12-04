import { z } from "zod";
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
  payrollRunResponseSchema,
  salarySlipResponseSchema,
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
  PAYROLL_RUN_NOT_FOUND: "This payroll generation run could not be found.",
  PAYROLL_RUN_IN_PROGRESS: "A payroll generation run is already queued or running for this period.",
  PAYROLL_QUEUE_UNAVAILABLE: "Payroll queue is temporarily unavailable. Please try again.",
  PAYROLL_NOT_FINALIZED: "Payroll for this month is still a draft. Finalize it before generating a salary slip.",
  SALARY_SLIP_NOT_FOUND: "This employee was not paid for the selected month.",
  UNPAID_LEAVE_NOT_FOUND: "This unpaid leave record could not be found.",
  EMPLOYEE_NOT_FOUND: "This employee could not be found.",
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

const apiErrorBodySchema = z.object({
  error: z.object({ code: z.string() }),
});

function extractFilenameFromHeader(header: string | null, fallback: string): string {
  if (!header) {
    return fallback;
  }
  const match = /filename="([^"]+)"/i.exec(header);
  return match?.[1] ?? fallback;
}

async function downloadBinaryFile(
  fetchRequest: typeof fetch,
  url: string,
  fallbackFilename: string,
): Promise<void> {
  const send = () =>
    fetchRequest(url, {
      method: "GET",
      cache: "no-store",
      credentials: "same-origin",
    });

  let response: Response;
  try {
    response = await send();
    if (response.status === 401) {
      const refresh = await fetchRequest("/api/auth/refresh", {
        method: "POST",
        cache: "no-store",
        credentials: "same-origin",
      });
      if (refresh.ok) {
        response = await send();
      }
    }
  } catch {
    throw new PayrollApiError(0, "NETWORK_ERROR", "Unable to reach the server. Please try again.");
  }

  if (!response.ok) {
    let payload: unknown;
    try {
      payload = await response.json();
    } catch {
      throw new PayrollApiError(response.status, "HTTP_ERROR", "Something went wrong. Please try again.");
    }
    const parsed = apiErrorBodySchema.safeParse(payload);
    const code = parsed.success ? parsed.data.error.code : "HTTP_ERROR";
    const message = Object.hasOwn(errorMessages, code)
      ? errorMessages[code]
      : "Something went wrong. Please try again.";
    throw new PayrollApiError(response.status, code, message);
  }

  const blob = await response.blob();
  const filename = extractFilenameFromHeader(
    response.headers.get("content-disposition"),
    fallbackFilename,
  );
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = objectUrl;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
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

    async getSalarySlip(employeeId: string, periodYear: number, periodMonth: number) {
      const body = await request(
        `/api/employees/${encodeURIComponent(employeeId)}/salary-slips/${periodYear}/${periodMonth}`,
        salarySlipResponseSchema,
      );
      return body.data;
    },

    async getSalarySlipByPayrollId(id: string) {
      const body = await request(
        `/api/payroll/${encodeURIComponent(id)}/salary-slip`,
        salarySlipResponseSchema,
      );
      return body.data;
    },

    async downloadSalarySlipPdf(employeeId: string, periodYear: number, periodMonth: number) {
      const monthStr = String(periodMonth).padStart(2, "0");
      await downloadBinaryFile(
        fetchRequest,
        `/api/employees/${encodeURIComponent(employeeId)}/salary-slips/${periodYear}/${periodMonth}/pdf`,
        `salary-slip-${periodYear}-${monthStr}.pdf`,
      );
    },

    async downloadSalarySlipPdfByPayrollId(id: string, fallbackFilename = "salary-slip.pdf") {
      await downloadBinaryFile(
        fetchRequest,
        `/api/payroll/${encodeURIComponent(id)}/salary-slip.pdf`,
        fallbackFilename,
      );
    },

    async generate(input: { periodYear: number; periodMonth: number; paydayDay: number }) {
      const body = await request("/api/payroll/generate", generatePayrollResponseSchema, {
        method: "POST",
        body: JSON.stringify(input),
      });
      return body.data;
    },

    async getRun(runId: string) {
      const body = await request(
        `/api/payroll/runs/${encodeURIComponent(runId)}`,
        payrollRunResponseSchema,
      );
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
