import type { SalaryTotals } from "../../salary-calculation/domain/salary-calculation.types.js";
import type {
  CalculationType,
  ComponentCategory,
  PercentageBasis,
} from "../../salary-components/domain/salary-component.types.js";

export type SalaryStructureStatus = "ACTIVE" | "INVALIDATED";

export interface SalaryStructureComponentSnapshot {
  id: string;
  componentId: string | null;
  componentCode: string;
  componentName: string;
  category: ComponentCategory;
  calculationType: CalculationType;
  percentageBasis: PercentageBasis | null;
  isProratable: boolean;
  value: string;
  baseAmount: string;
  calculatedAmount: string;
  sortOrder: number;
}

export interface SalaryStructure {
  id: string;
  employeeId: string;
  employmentPeriodId: string;
  sourceTemplateId: string | null;
  sourceTemplateName: string | null;
  currencyCode: string;
  currencyPrecision: number;
  effectiveFrom: string;
  effectiveTo: string | null;
  status: SalaryStructureStatus;
  components: SalaryStructureComponentSnapshot[];
  totals: SalaryTotals;
  createdAt: string;
  updatedAt: string;
}

export interface SalaryStructureComponentInput {
  componentId: string;
  value?: string | number;
  sortOrder?: number;
}

export interface AssignSalaryStructureInput {
  sourceTemplateId?: string | null;
  currencyCode: string;
  effectiveFrom: string;
  components?: SalaryTemplateStyleInput[];
}

export interface UpdateSalaryStructureInput {
  sourceTemplateId?: string | null;
  currencyCode?: string;
  components?: SalaryTemplateStyleInput[];
}

type SalaryTemplateStyleInput = SalaryStructureComponentInput;

export interface NormalizedStructureComponentSnapshot {
  componentId: string;
  componentCode: string;
  componentName: string;
  category: ComponentCategory;
  calculationType: CalculationType;
  percentageBasis: PercentageBasis | null;
  isProratable: boolean;
  value: string;
  sortOrder: number;
}

export interface CreateSalaryStructureData {
  employeeId: string;
  employmentPeriodId: string;
  sourceTemplateId: string | null;
  currencyCode: string;
  effectiveFrom: string;
  effectiveTo: string | null;
  predecessorToClose: { id: string; effectiveTo: string } | null;
  components: NormalizedStructureComponentSnapshot[];
}

export interface ReplaceSalaryStructureData {
  existingStructureId: string;
  employeeId: string;
  employmentPeriodId: string;
  sourceTemplateId: string | null;
  currencyCode: string;
  effectiveFrom: string;
  effectiveTo: string | null;
  components: NormalizedStructureComponentSnapshot[];
}

export interface FinalizedPayrollPeriod {
  periodYear: number;
  periodMonth: number;
}

export interface ListSalaryStructuresQuery {
  includeInvalidated?: boolean;
}

export type SalaryStructureErrorCode =
  | "INVALID_STRUCTURE_DATA"
  | "EMPLOYEE_NOT_FOUND"
  | "EMPLOYEE_INACTIVE"
  | "TEMPLATE_NOT_FOUND"
  | "INACTIVE_TEMPLATE_NOT_ALLOWED"
  | "TEMPLATE_CURRENCY_MISMATCH"
  | "SALARY_CURRENCY_MISMATCH"
  | "UNSUPPORTED_CURRENCY"
  | "COMPONENT_NOT_FOUND"
  | "INACTIVE_COMPONENT_NOT_ALLOWED"
  | "DUPLICATE_STRUCTURE_COMPONENT"
  | "BASIC_COMPONENT_REQUIRED"
  | "INVALID_BASIC_COMPONENT"
  | "FIXED_COMPONENT_CURRENCY_MISMATCH"
  | "INVALID_EFFECTIVE_DATE"
  | "OVERLAPPING_REVISION"
  | "FINALIZED_PERIOD_CONFLICT"
  | "STRUCTURE_NOT_FOUND"
  | "STRUCTURE_ALREADY_INVALIDATED";
