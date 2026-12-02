import { z } from "zod";
import type { SalaryTemplateDraftItem } from "../../salary-templates/schemas/salary-template.schemas";
import {
  nullableSalaryStructureResponseSchema,
  salaryStructureListResponseSchema,
  salaryStructureResponseSchema,
} from "../schemas/salary-structure.schemas";

export class SalaryStructureApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "SalaryStructureApiError";
  }
}

const errorSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string().optional(),
  }),
});

const errorMessages: Record<string, string> = {
  EMPLOYEE_INACTIVE: "Inactive employees cannot receive new salary revisions.",
  INACTIVE_TEMPLATE_NOT_ALLOWED: "Inactive templates cannot be newly assigned.",
  TEMPLATE_CURRENCY_MISMATCH: "Template currency must match the salary currency.",
  SALARY_CURRENCY_MISMATCH: "Salary revisions in the same employment period must use the same currency.",
  UNSUPPORTED_CURRENCY: "Select an active supported currency.",
  INACTIVE_COMPONENT_NOT_ALLOWED: "Inactive components cannot be newly assigned.",
  DUPLICATE_STRUCTURE_COMPONENT: "Each component can appear only once in a salary structure.",
  BASIC_COMPONENT_REQUIRED: "Salary structure must include the BASIC component.",
  INVALID_BASIC_COMPONENT: "BASIC must be a strictly positive fixed earning.",
  FIXED_COMPONENT_CURRENCY_MISMATCH: "Enter an explicit amount matching the salary currency for fixed components.",
  INVALID_EFFECTIVE_DATE:
    "Initial assignments must start on the joining date, and revisions must take effect on the first day of a calendar month.",
  OVERLAPPING_REVISION: "A salary revision already exists for this effective date.",
  FINALIZED_PERIOD_CONFLICT: "Cannot modify a salary structure covering a period with finalized payroll.",
  STRUCTURE_ALREADY_INVALIDATED: "This salary structure has already been superseded and cannot be edited.",
  DEDUCTIONS_EXCEED_GROSS: "Total deductions cannot exceed gross salary.",
  INVALID_SESSION: "Your session has expired. Please sign in again.",
};

async function readApiResponse(response: Response): Promise<unknown> {
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const parsed = errorSchema.safeParse(payload);
    const code = parsed.success ? parsed.data.error.code : "HTTP_ERROR";
    const message = errorMessages[code] ?? (parsed.success && parsed.data.error.message ? parsed.data.error.message : "Something went wrong. Please try again.");
    throw new SalaryStructureApiError(response.status, code, message);
  }
  return payload;
}

export function salaryStructureErrorMessage(error: unknown): string {
  return error instanceof SalaryStructureApiError
    ? error.message
    : "Something went wrong. Please try again.";
}

export function createSalaryStructureApi(fetchRequest: typeof fetch = fetch) {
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
      throw new SalaryStructureApiError(0, "NETWORK_ERROR", "We couldn't reach ACME. Check your connection and try again.");
    }
    const payload = await readApiResponse(response);
    const parsed = schema.safeParse(payload);
    if (!parsed.success) {
      throw new SalaryStructureApiError(502, "UNEXPECTED_RESPONSE", "We received an unexpected response. Please try again.");
    }
    return parsed.data;
  }

  return {
    async listByEmployee(token: string, employeeId: string, includeInvalidated = true) {
      const qs = includeInvalidated ? "?includeInvalidated=true" : "";
      return (await request(`/api/employees/${employeeId}/salary-structures${qs}`, token, salaryStructureListResponseSchema)).data;
    },
    async getApplicable(token: string, employeeId: string, asOf?: string) {
      const qs = asOf ? `?asOf=${encodeURIComponent(asOf)}` : "";
      return (
        await request(
          `/api/employees/${employeeId}/salary-structures/applicable${qs}`,
          token,
          nullableSalaryStructureResponseSchema,
        )
      ).data;
    },
    async assign(
      token: string,
      employeeId: string,
      input: {
        sourceTemplateId: string | null;
        currencyCode: string;
        effectiveFrom: string;
        components: SalaryTemplateDraftItem[];
      },
    ) {
      return (
        await request(`/api/employees/${employeeId}/salary-structures`, token, salaryStructureResponseSchema, {
          method: "POST",
          body: JSON.stringify({
            sourceTemplateId: input.sourceTemplateId,
            currencyCode: input.currencyCode,
            effectiveFrom: input.effectiveFrom,
            components: input.components.map((item, idx) => ({
              componentId: item.componentId,
              value: item.value.trim(),
              sortOrder: idx + 1,
            })),
          }),
        })
      ).data;
    },
    async update(
      token: string,
      structureId: string,
      input: {
        sourceTemplateId: string | null;
        currencyCode: string;
        components: SalaryTemplateDraftItem[];
      },
    ) {
      return (
        await request(`/api/salary-structures/${structureId}`, token, salaryStructureResponseSchema, {
          method: "PATCH",
          body: JSON.stringify({
            sourceTemplateId: input.sourceTemplateId,
            currencyCode: input.currencyCode,
            components: input.components.map((item, idx) => ({
              componentId: item.componentId,
              value: item.value.trim(),
              sortOrder: idx + 1,
            })),
          }),
        })
      ).data;
    },
  };
}

export type SalaryStructureApi = ReturnType<typeof createSalaryStructureApi>;
