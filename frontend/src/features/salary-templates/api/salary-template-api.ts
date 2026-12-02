import { z } from "zod";
import {
  salaryCalculationResponseSchema,
  salaryTemplateListResponseSchema,
  salaryTemplateResponseSchema,
} from "../schemas/salary-template.schemas";
import type {
  SalaryTemplateDraftItem,
  SalaryTemplateFilters,
} from "../schemas/salary-template.schemas";

export class SalaryTemplateApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "SalaryTemplateApiError";
  }
}

const errorSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string().optional(),
  }),
});

const errorMessages: Record<string, string> = {
  TEMPLATE_NAME_ALREADY_EXISTS: "A salary template with this name already exists.",
  TEMPLATE_NOT_FOUND: "This salary template could not be found.",
  UNSUPPORTED_CURRENCY: "Select an active supported currency.",
  COMPONENT_NOT_FOUND: "One or more selected components could not be found.",
  INACTIVE_COMPONENT_NOT_ALLOWED: "Inactive components cannot be assigned to a template.",
  DUPLICATE_TEMPLATE_COMPONENT: "Each component can appear only once in a template.",
  BASIC_COMPONENT_REQUIRED: "Templates must include the BASIC salary component.",
  INVALID_BASIC_COMPONENT: "BASIC must be a strictly positive fixed earning.",
  FIXED_COMPONENT_CURRENCY_MISMATCH: "Enter an explicit amount matching the template currency for fixed components.",
  DEDUCTIONS_EXCEED_GROSS: "Total deductions cannot exceed gross salary.",
  INVALID_TEMPLATE_DATA: "Please check the template details and try again.",
  INVALID_REQUEST: "Please check the entered template details and try again.",
  INVALID_SESSION: "Your session has expired. Please sign in again.",
};

async function readApiResponse(response: Response): Promise<unknown> {
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const parsed = errorSchema.safeParse(payload);
    const code = parsed.success ? parsed.data.error.code : "HTTP_ERROR";
    const message = errorMessages[code] ?? "Something went wrong. Please try again.";
    throw new SalaryTemplateApiError(response.status, code, message);
  }
  return payload;
}

export function salaryTemplateErrorMessage(error: unknown): string {
  return error instanceof SalaryTemplateApiError
    ? error.message
    : "Something went wrong. Please try again.";
}

function buildFilterQueryString(filters: SalaryTemplateFilters): string {
  const params = new URLSearchParams();
  if (filters.search?.trim()) {
    params.set("search", filters.search.trim());
  }
  if (filters.currencyCode?.trim()) {
    params.set("currencyCode", filters.currencyCode.trim().toUpperCase());
  }
  if (filters.isActive !== undefined) {
    params.set("isActive", String(filters.isActive));
  }
  const qs = params.toString();
  return qs ? `?${qs}` : "";
}

function toComponentsPayload(items: SalaryTemplateDraftItem[]) {
  return items.map((item, idx) => ({
    componentId: item.componentId,
    value: item.value.trim(),
    sortOrder: idx + 1,
  }));
}

export function createSalaryTemplateApi(fetchRequest: typeof fetch = fetch) {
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
      throw new SalaryTemplateApiError(0, "NETWORK_ERROR", "We couldn't reach ACME. Check your connection and try again.");
    }
    const payload = await readApiResponse(response);
    const parsed = schema.safeParse(payload);
    if (!parsed.success) {
      throw new SalaryTemplateApiError(502, "UNEXPECTED_RESPONSE", "We received an unexpected response. Please try again.");
    }
    return parsed.data;
  }

  return {
    async list(token: string, filters: SalaryTemplateFilters = {}) {
      const qs = buildFilterQueryString(filters);
      return (await request(`/api/salary-templates${qs}`, token, salaryTemplateListResponseSchema)).data;
    },
    async create(
      token: string,
      input: {
        name: string;
        description: string;
        currencyCode: string;
        isActive: boolean;
        components: SalaryTemplateDraftItem[];
      },
    ) {
      return (
        await request("/api/salary-templates", token, salaryTemplateResponseSchema, {
          method: "POST",
          body: JSON.stringify({
            name: input.name.trim(),
            description: input.description.trim() ? input.description.trim() : null,
            currencyCode: input.currencyCode,
            isActive: input.isActive,
            components: toComponentsPayload(input.components),
          }),
        })
      ).data;
    },
    async update(
      token: string,
      id: string,
      input: {
        name: string;
        description: string;
        currencyCode: string;
        isActive: boolean;
        components: SalaryTemplateDraftItem[];
      },
    ) {
      return (
        await request(`/api/salary-templates/${id}`, token, salaryTemplateResponseSchema, {
          method: "PATCH",
          body: JSON.stringify({
            name: input.name.trim(),
            description: input.description.trim() ? input.description.trim() : null,
            currencyCode: input.currencyCode,
            isActive: input.isActive,
            components: toComponentsPayload(input.components),
          }),
        })
      ).data;
    },
    async preview(
      token: string,
      input: {
        currencyCode: string;
        components: SalaryTemplateDraftItem[];
      },
    ) {
      return (
        await request("/api/salary-templates/preview", token, salaryCalculationResponseSchema, {
          method: "POST",
          body: JSON.stringify({
            currencyCode: input.currencyCode,
            components: toComponentsPayload(input.components),
          }),
        })
      ).data;
    },
  };
}

export type SalaryTemplateApi = ReturnType<typeof createSalaryTemplateApi>;
