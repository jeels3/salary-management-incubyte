export type SalaryComponentCategory = "EARNING" | "DEDUCTION" | "EMPLOYER_CONTRIBUTION";

export type SalaryCalculationType = "FIXED" | "PERCENTAGE";

export type SalaryPercentageBasis = "BASIC" | "GROSS";

export interface SalaryComponentInput {
  code: string;
  name: string;
  category: SalaryComponentCategory;
  calculationType: SalaryCalculationType;
  percentageBasis: SalaryPercentageBasis | null;
  value: string | number;
}

export interface SalaryCalculationInput {
  currencyCode: string;
  currencyPrecision?: number;
  components: SalaryComponentInput[];
}

export interface CalculatedSalaryComponent {
  code: string;
  name: string;
  category: SalaryComponentCategory;
  calculationType: SalaryCalculationType;
  percentageBasis: SalaryPercentageBasis | null;
  configuredValue: string;
  baseAmount: string;
  calculatedAmount: string;
}

export interface SalaryTotals {
  gross: string;
  deductions: string;
  net: string;
  employerContributions: string;
  ctc: string;
}

export interface SalaryCalculationResult {
  currencyCode: string;
  currencyPrecision: number;
  components: CalculatedSalaryComponent[];
  totals: SalaryTotals;
}

export type SalaryCalculationErrorCode =
  | "INVALID_CALCULATION_INPUT"
  | "DUPLICATE_COMPONENT_CODE"
  | "BASIC_COMPONENT_REQUIRED"
  | "INVALID_BASIC_COMPONENT"
  | "NEGATIVE_COMPONENT_VALUE"
  | "INVALID_PERCENTAGE_BASIS"
  | "DEDUCTIONS_EXCEED_GROSS";
