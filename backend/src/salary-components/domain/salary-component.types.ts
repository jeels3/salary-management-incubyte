export type ComponentCategory = "EARNING" | "DEDUCTION" | "EMPLOYER_CONTRIBUTION";

export type CalculationType = "FIXED" | "PERCENTAGE";

export type PercentageBasis = "BASIC" | "GROSS";

export interface Currency {
  code: string;
  name: string;
  decimalPrecision: number;
  isActive: boolean;
}

export interface SalaryComponent {
  id: string;
  code: string;
  name: string;
  description: string | null;
  category: ComponentCategory;
  calculationType: CalculationType;
  percentageBasis: PercentageBasis | null;
  defaultValue: string;
  defaultCurrencyCode: string | null;
  isProratable: boolean;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CreateSalaryComponentInput {
  code: string;
  name: string;
  description?: string | null;
  category: ComponentCategory;
  calculationType: CalculationType;
  percentageBasis?: PercentageBasis | null;
  defaultValue: string | number;
  defaultCurrencyCode?: string | null;
  isProratable?: boolean;
  isActive?: boolean;
}

export interface UpdateSalaryComponentInput {
  code?: string;
  name?: string;
  description?: string | null;
  category?: ComponentCategory;
  calculationType?: CalculationType;
  percentageBasis?: PercentageBasis | null;
  defaultValue?: string | number;
  defaultCurrencyCode?: string | null;
  isProratable?: boolean;
  isActive?: boolean;
}

export interface NormalizedSalaryComponentData {
  code: string;
  name: string;
  description: string | null;
  category: ComponentCategory;
  calculationType: CalculationType;
  percentageBasis: PercentageBasis | null;
  defaultValue: string;
  defaultCurrencyCode: string | null;
  isProratable: boolean;
  isActive: boolean;
}

export interface SalaryComponentListQuery {
  search?: string;
  category?: ComponentCategory;
  calculationType?: CalculationType;
  isActive?: boolean;
}

export type SalaryComponentErrorCode =
  | "INVALID_COMPONENT_DATA"
  | "COMPONENT_CODE_ALREADY_EXISTS"
  | "COMPONENT_NOT_FOUND"
  | "INVALID_PERCENTAGE_BASIS"
  | "INVALID_BASIC_COMPONENT"
  | "UNSUPPORTED_CURRENCY";
