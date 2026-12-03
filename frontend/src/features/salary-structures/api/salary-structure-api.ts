import { createApiClient } from "../../../shared/api/api-client";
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

export function salaryStructureErrorMessage(error: unknown): string {
  return error instanceof SalaryStructureApiError
    ? error.message
    : "Something went wrong. Please try again.";
}

export function createSalaryStructureApi(fetchRequest: typeof fetch = fetch) {
  const request = createApiClient({
    fetchRequest,
    errorMessages,
    createError: (status, code, message) => new SalaryStructureApiError(status, code, message),
  });

  return {
    async listByEmployee(employeeId: string, includeInvalidated = true) {
      const qs = includeInvalidated ? "?includeInvalidated=true" : "";
      return (await request(`/api/employees/${employeeId}/salary-structures${qs}`, salaryStructureListResponseSchema)).data;
    },
    async getApplicable(employeeId: string, asOf?: string) {
      const qs = asOf ? `?asOf=${encodeURIComponent(asOf)}` : "";
      return (
        await request(
          `/api/employees/${employeeId}/salary-structures/applicable${qs}`,
          nullableSalaryStructureResponseSchema,
        )
      ).data;
    },
    async assign(
      employeeId: string,
      input: {
        sourceTemplateId: string | null;
        currencyCode: string;
        effectiveFrom: string;
        components: SalaryTemplateDraftItem[];
      },
    ) {
      return (
        await request(`/api/employees/${employeeId}/salary-structures`, salaryStructureResponseSchema, {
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
      structureId: string,
      input: {
        sourceTemplateId: string | null;
        currencyCode: string;
        components: SalaryTemplateDraftItem[];
      },
    ) {
      return (
        await request(`/api/salary-structures/${structureId}`, salaryStructureResponseSchema, {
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
