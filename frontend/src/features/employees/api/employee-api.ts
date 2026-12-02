import { z } from "zod";
import {
  employeeListResponseSchema,
  employeeResponseSchema,
} from "../schemas/employee.schemas";
import type {
  CreateEmployeeFormInput,
  EmployeeListFilters,
  UpdateEmployeeFormInput,
} from "../schemas/employee.schemas";

export class EmployeeApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "EmployeeApiError";
  }
}

const errorSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string().optional(),
  }),
});

const errorMessages: Record<string, string> = {
  EMPLOYEE_CODE_ALREADY_EXISTS: "An employee with this employee ID already exists.",
  EMPLOYEE_EMAIL_ALREADY_EXISTS: "An employee with this email address already exists.",
  EMPLOYEE_NOT_FOUND: "This employee could not be found.",
  EMPLOYEE_ALREADY_INACTIVE: "This employee is already inactive.",
  EMPLOYEE_ALREADY_ACTIVE: "This employee is already active.",
  INVALID_LAST_WORKING_DATE: "Last working date cannot precede the active joining date.",
  INVALID_REACTIVATION_DATE: "New joining date must be after the previous employment period end date.",
  INVALID_EMPLOYEE_DATA: "Please check the employee details and try again.",
  INVALID_REQUEST: "Please check the entered values and try again.",
  INVALID_SESSION: "Your session has expired. Please sign in again.",
};

async function readEmployeeResponse(response: Response): Promise<unknown> {
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const parsed = errorSchema.safeParse(payload);
    const code = parsed.success ? parsed.data.error.code : "HTTP_ERROR";
    const message = errorMessages[code] ?? "Something went wrong. Please try again.";
    throw new EmployeeApiError(response.status, code, message);
  }
  return payload;
}

export function employeeErrorMessage(error: unknown): string {
  return error instanceof EmployeeApiError ? error.message : "Something went wrong. Please try again.";
}

function buildListQueryString(filters: EmployeeListFilters): string {
  const params = new URLSearchParams();
  if (filters.search?.trim()) {
    params.set("search", filters.search.trim());
  }
  if (filters.country?.trim()) {
    params.set("country", filters.country.trim());
  }
  if (filters.department?.trim()) {
    params.set("department", filters.department.trim());
  }
  if (filters.employmentType) {
    params.set("employmentType", filters.employmentType);
  }
  if (filters.status) {
    params.set("status", filters.status);
  }
  params.set("sortBy", filters.sortBy);
  params.set("sortOrder", filters.sortOrder);
  params.set("page", String(filters.page));
  params.set("pageSize", String(filters.pageSize));
  return params.toString();
}

export function createEmployeeApi(fetchRequest: typeof fetch = fetch) {
  async function request<T>(path: string, schema: z.ZodType<T>, init: RequestInit = {}) {
    let response: Response;
    try {
      response = await fetchRequest(`/api/employees${path}`, {
        ...init,
        headers: {
          ...(init.body ? { "Content-Type": "application/json" } : {}),
          ...init.headers,
        },
        cache: "no-store",
        credentials: "same-origin",
      });
    } catch {
      throw new EmployeeApiError(0, "NETWORK_ERROR", "We couldn't reach ACME. Check your connection and try again.");
    }
    const payload = await readEmployeeResponse(response);
    const parsed = schema.safeParse(payload);
    if (!parsed.success) {
      throw new EmployeeApiError(502, "UNEXPECTED_RESPONSE", "We received an unexpected response. Please try again.");
    }
    return parsed.data;
  }

  return {
    async list(filters: EmployeeListFilters) {
      const qs = buildListQueryString(filters);
      return (await request(`?${qs}`, employeeListResponseSchema)).data;
    },
    async create(input: CreateEmployeeFormInput) {
      return (
        await request("", employeeResponseSchema, {
          method: "POST",
          body: JSON.stringify(input),
        })
      ).data;
    },
    async getById(id: string) {
      return (await request(`/${id}`, employeeResponseSchema)).data;
    },
    async update(id: string, input: UpdateEmployeeFormInput) {
      return (
        await request(`/${id}`, employeeResponseSchema, {
          method: "PATCH",
          body: JSON.stringify(input),
        })
      ).data;
    },
    async deactivate(id: string, lastWorkingDate: string) {
      return (
        await request(`/${id}/deactivate`, employeeResponseSchema, {
          method: "POST",
          body: JSON.stringify({ lastWorkingDate }),
        })
      ).data;
    },
    async reactivate(id: string, joiningDate: string) {
      return (
        await request(`/${id}/reactivate`, employeeResponseSchema, {
          method: "POST",
          body: JSON.stringify({ joiningDate }),
        })
      ).data;
    },
  };
}

export type EmployeeApi = ReturnType<typeof createEmployeeApi>;
