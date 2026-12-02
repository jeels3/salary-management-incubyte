import { createApiClient } from "../../../shared/api/api-client";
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
  const request = createApiClient({
    fetchRequest,
    errorMessages,
    createError: (status, code, message) => new SalaryComponentApiError(status, code, message),
  });

  return {
    async listCurrencies() {
      return (await request("/api/currencies", currencyListResponseSchema)).data;
    },
    async list(filters: SalaryComponentFilters = {}) {
      const qs = buildFilterQueryString(filters);
      return (await request(`/api/salary-components${qs}`, salaryComponentListResponseSchema)).data;
    },
    async create(values: SalaryComponentFormValues) {
      return (
        await request("/api/salary-components", salaryComponentResponseSchema, {
          method: "POST",
          body: JSON.stringify(toPayload(values)),
        })
      ).data;
    },
    async update(id: string, values: SalaryComponentFormValues) {
      return (
        await request(`/api/salary-components/${id}`, salaryComponentResponseSchema, {
          method: "PATCH",
          body: JSON.stringify(toPayload(values)),
        })
      ).data;
    },
  };
}

export type SalaryComponentApi = ReturnType<typeof createSalaryComponentApi>;
