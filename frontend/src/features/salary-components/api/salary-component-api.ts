import { z } from "zod";
import {
  currencyListResponseSchema,
  salaryComponentListResponseSchema,
  salaryComponentResponseSchema,
} from "../schemas/salary-component.schemas";
import type {
  SalaryComponentFilters,
  SalaryComponentFormValues,
} from "../schemas/salary-component.schemas";

export class SalaryComponentApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "SalaryComponentApiError";
  }
}

const errorSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string().optional(),
  }),
});

const errorMessages: Record<string, string> = {
  COMPONENT_CODE_ALREADY_EXISTS: "A salary component with this code already exists.",
  COMPONENT_NOT_FOUND: "This salary component could not be found.",
  INVALID_PERCENTAGE_BASIS: "Percentage earnings can use BASIC basis only.",
  INVALID_BASIC_COMPONENT: "BASIC must remain an active, positive fixed earning.",
  UNSUPPORTED_CURRENCY: "Select an active supported currency.",
  INVALID_COMPONENT_DATA: "Please check the salary component details and try again.",
  INVALID_REQUEST: "Please check the entered values and try again.",
  INVALID_SESSION: "Your session has expired. Please sign in again.",
};

async function readApiResponse(response: Response): Promise<unknown> {
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const parsed = errorSchema.safeParse(payload);
    const code = parsed.success ? parsed.data.error.code : "HTTP_ERROR";
    const message = errorMessages[code] ?? "Something went wrong. Please try again.";
    throw new SalaryComponentApiError(response.status, code, message);
  }
  return payload;
}

export function salaryComponentErrorMessage(error: unknown): string {
  return error instanceof SalaryComponentApiError
    ? error.message
    : "Something went wrong. Please try again.";
}

function toPayload(values: SalaryComponentFormValues) {
  const isFixed = values.calculationType === "FIXED";
  return {
    code: values.code.trim(),
    name: values.name.trim(),
    description: values.description?.trim() ? values.description.trim() : null,
    category: values.category,
    calculationType: values.calculationType,
    percentageBasis: isFixed ? null : values.percentageBasis,
    defaultValue: values.defaultValue.trim(),
    defaultCurrencyCode: isFixed ? values.defaultCurrencyCode : null,
    isProratable: values.isProratable,
    isActive: values.isActive,
  };
}

function buildFilterQueryString(filters: SalaryComponentFilters): string {
  const params = new URLSearchParams();
  if (filters.search?.trim()) {
    params.set("search", filters.search.trim());
  }
  if (filters.category) {
    params.set("category", filters.category);
  }
  if (filters.calculationType) {
    params.set("calculationType", filters.calculationType);
  }
  if (filters.isActive !== undefined) {
    params.set("isActive", String(filters.isActive));
  }
  const qs = params.toString();
  return qs ? `?${qs}` : "";
}

export function createSalaryComponentApi(fetchRequest: typeof fetch = fetch) {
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
        cache: "no-store",
        credentials: "omit",
      });
    } catch {
      throw new SalaryComponentApiError(0, "NETWORK_ERROR", "We couldn't reach ACME. Check your connection and try again.");
    }
    const payload = await readApiResponse(response);
    const parsed = schema.safeParse(payload);
    if (!parsed.success) {
      throw new SalaryComponentApiError(502, "UNEXPECTED_RESPONSE", "We received an unexpected response. Please try again.");
    }
    return parsed.data;
  }

  return {
    async listCurrencies(token: string) {
      return (await request("/api/currencies", token, currencyListResponseSchema)).data;
    },
    async list(token: string, filters: SalaryComponentFilters = {}) {
      const qs = buildFilterQueryString(filters);
      return (await request(`/api/salary-components${qs}`, token, salaryComponentListResponseSchema)).data;
    },
    async create(token: string, values: SalaryComponentFormValues) {
      return (
        await request("/api/salary-components", token, salaryComponentResponseSchema, {
          method: "POST",
          body: JSON.stringify(toPayload(values)),
        })
      ).data;
    },
    async update(token: string, id: string, values: SalaryComponentFormValues) {
      return (
        await request(`/api/salary-components/${id}`, token, salaryComponentResponseSchema, {
          method: "PATCH",
          body: JSON.stringify(toPayload(values)),
        })
      ).data;
    },
  };
}

export type SalaryComponentApi = ReturnType<typeof createSalaryComponentApi>;
