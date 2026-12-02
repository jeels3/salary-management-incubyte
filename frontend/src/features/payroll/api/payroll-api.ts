import { z } from "zod";
import {
  bulkFinalizeResponseSchema,
  generatePayrollResponseSchema,
  listPayrollResponseSchema,
  payrollRecordResponseSchema,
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

const errorSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string().optional(),
  }),
});

const errorMessages: Record<string, string> = {
  INVALID_PAYROLL_PERIOD: "Enter a valid payroll year and month.",
  INVALID_PAYDAY: "Payday must be between 1 and 28.",
  PAYROLL_NOT_FOUND: "This payroll record could not be found.",
  PAYROLL_ALREADY_FINALIZED: "Finalized payroll records are locked and cannot be modified.",
  EMPLOYEE_NOT_ELIGIBLE: "This employee has no eligible employment days in that month.",
  NO_ACTIVE_SALARY_STRUCTURE: "This employee has no active salary structure for that period.",
  DEDUCTIONS_EXCEED_GROSS: "Total deductions exceed gross salary for this period.",
  INVALID_REQUEST: "Please check the entered values and try again.",
  INVALID_SESSION: "Your session has expired. Please sign in again.",
};

async function readApiResponse(response: Response): Promise<unknown> {
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const parsed = errorSchema.safeParse(payload);
    const code = parsed.success ? parsed.data.error.code : "HTTP_ERROR";
    const message = errorMessages[code] ?? "Something went wrong. Please try again.";
    throw new PayrollApiError(response.status, code, message);
  }
  return payload;
}

export function payrollErrorMessage(error: unknown): string {
  return error instanceof PayrollApiError ? error.message : "Something went wrong. Please try again.";
}

export interface PayrollFilters {
  periodYear?: number;
  periodMonth?: number;
  status?: PayrollStatus;
  search?: string;
  page?: number;
  pageSize?: number;
}

export function createPayrollApi(fetchRequest: typeof fetch = fetch) {
  async function request<T>(url: string, token: string, schema: z.ZodType<T>, init: RequestInit = {}) {
    let response: Response;
    try {
      response = await fetchRequest(url, {
        ...init,
        headers: {
          ...(init.body ? { "Content-Type": "application/json" } : {}),
          Authorization: `Bearer ${token}`,
          ...init.headers,
        },
      });
    } catch {
      throw new PayrollApiError(0, "NETWORK_ERROR", "Unable to reach the server. Please try again.");
    }
    const payload = await readApiResponse(response);
    return schema.parse(payload);
  }

  return {
    async list(token: string, filters: PayrollFilters = {}) {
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
      const body = await request(`/api/payroll${qs ? `?${qs}` : ""}`, token, listPayrollResponseSchema);
      return body.data;
    },

    async getById(token: string, id: string) {
      const body = await request(`/api/payroll/${encodeURIComponent(id)}`, token, payrollRecordResponseSchema);
      return body.data;
    },

    async generate(token: string, input: { periodYear: number; periodMonth: number; paydayDay: number }) {
      const body = await request("/api/payroll/generate", token, generatePayrollResponseSchema, {
        method: "POST",
        body: JSON.stringify(input),
      });
      return body.data;
    },

    async recalculate(token: string, id: string) {
      const body = await request(
        `/api/payroll/${encodeURIComponent(id)}/recalculate`,
        token,
        payrollRecordResponseSchema,
        { method: "POST" },
      );
      return body.data;
    },

    async updatePayday(token: string, id: string, paydayDay: number) {
      const body = await request(
        `/api/payroll/${encodeURIComponent(id)}`,
        token,
        payrollRecordResponseSchema,
        {
          method: "PATCH",
          body: JSON.stringify({ paydayDay }),
        },
      );
      return body.data;
    },

    async finalize(token: string, id: string) {
      const body = await request(
        `/api/payroll/${encodeURIComponent(id)}/finalize`,
        token,
        payrollRecordResponseSchema,
        { method: "POST" },
      );
      return body.data;
    },

    async finalizePeriod(token: string, input: { periodYear: number; periodMonth: number }) {
      const body = await request("/api/payroll/finalize", token, bulkFinalizeResponseSchema, {
        method: "POST",
        body: JSON.stringify(input),
      });
      return body.data;
    },
  };
}

export type PayrollApi = ReturnType<typeof createPayrollApi>;
