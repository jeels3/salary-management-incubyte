import type {
  CalculationType,
  ComponentCategory,
  PercentageBasis,
} from "../../salary-components/domain/salary-component.types.js";

export interface SalaryTemplateComponentItem {
  id: string;
  componentId: string;
  componentCode: string;
  componentName: string;
  category: ComponentCategory;
  calculationType: CalculationType;
  percentageBasis: PercentageBasis | null;
  isProratable: boolean;
  isActive: boolean;
  value: string;
  sortOrder: number;
}

export interface SalaryTemplate {
  id: string;
  name: string;
  description: string | null;
  currencyCode: string;
  isActive: boolean;
  components: SalaryTemplateComponentItem[];
  createdAt: string;
  updatedAt: string;
}

export interface SalaryTemplateComponentInput {
  componentId: string;
  value?: string | number;
  sortOrder?: number;
}

export interface CreateSalaryTemplateInput {
  name: string;
  description?: string | null;
  currencyCode: string;
  isActive?: boolean;
  components: SalaryTemplateComponentInput[];
}

export interface UpdateSalaryTemplateInput {
  name?: string;
  description?: string | null;
  currencyCode?: string;
  isActive?: boolean;
  components?: SalaryTemplateComponentInput[];
}

export interface PreviewSalaryTemplateInput {
  currencyCode: string;
  components: SalaryTemplateComponentInput[];
}

export interface NormalizedTemplateComponentData {
  componentId: string;
  value: string;
  sortOrder: number;
}

export interface NormalizedSalaryTemplateData {
  name: string;
  description: string | null;
  currencyCode: string;
  isActive: boolean;
  components: NormalizedTemplateComponentData[];
}

export interface SalaryTemplateListQuery {
  search?: string;
  currencyCode?: string;
  isActive?: boolean;
}

export type SalaryTemplateErrorCode =
  | "INVALID_TEMPLATE_DATA"
  | "TEMPLATE_NAME_ALREADY_EXISTS"
  | "TEMPLATE_NOT_FOUND"
  | "UNSUPPORTED_CURRENCY"
  | "COMPONENT_NOT_FOUND"
  | "INACTIVE_COMPONENT_NOT_ALLOWED"
  | "DUPLICATE_TEMPLATE_COMPONENT"
  | "BASIC_COMPONENT_REQUIRED"
  | "INVALID_BASIC_COMPONENT"
  | "FIXED_COMPONENT_CURRENCY_MISMATCH";
