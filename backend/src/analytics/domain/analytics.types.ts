import type { EmploymentType, EmployeeStatus } from "../../employees/domain/employee.types.js";
import type { ComponentCategory } from "../../salary-components/domain/salary-component.types.js";

export type AnalyticsMetric = "gross" | "net" | "ctc";

export interface AnalyticsQuery {
  metric: AnalyticsMetric;
  periodYear?: number;
  periodMonth?: number;
  country?: string;
  department?: string;
  employmentType?: EmploymentType;
  employeeStatus?: EmployeeStatus;
  minSalaryUsd?: string;
  maxSalaryUsd?: string;
}

export interface AnalyticsFilterOptions {
  periods: Array<{ periodYear: number; periodMonth: number }>;
  countries: string[];
  departments: string[];
}

export interface LocalCurrencyTotal {
  currencyCode: string;
  recordCount: number;
  grossAmount: string;
  deductionsAmount: string;
  netAmount: string;
  employerContributionsAmount: string;
  ctcAmount: string;
}

export interface AnalyticsGroupBreakdown {
  key: string;
  headcount: number;
  recordCount: number;
  totalUsd: string;
  averageUsd: string;
}

export interface AnalyticsComponentBreakdown {
  componentCode: string;
  componentName: string;
  category: ComponentCategory;
  recordCount: number;
  totalUsd: string;
}

export interface AnalyticsDistributionBucket {
  label: string;
  minInclusiveUsd: string;
  maxInclusiveUsd: string;
  count: number;
}

export interface AnalyticsMonthlyTrendPoint {
  periodYear: number;
  periodMonth: number;
  headcount: number;
  recordCount: number;
  grossUsd: string;
  deductionsUsd: string;
  netUsd: string;
  employerContributionsUsd: string;
  ctcUsd: string;
  selectedMetricUsd: string;
}

export interface AnalyticsReport {
  metric: AnalyticsMetric;
  headcount: number;
  recordCount: number;
  totalFinalizedRecords: number;
  recordsExcludedWithoutFx: number;
  totals: {
    grossUsd: string;
    deductionsUsd: string;
    netUsd: string;
    employerContributionsUsd: string;
    ctcUsd: string;
    selectedMetricUsd: string;
  };
  averageUsd: string | null;
  medianUsd: string | null;
  minUsd: string | null;
  maxUsd: string | null;
  localCurrencyTotals: LocalCurrencyTotal[];
  distribution: AnalyticsDistributionBucket[];
  monthlyTrend: AnalyticsMonthlyTrendPoint[];
  byCountry: AnalyticsGroupBreakdown[];
  byDepartment: AnalyticsGroupBreakdown[];
  byComponent: AnalyticsComponentBreakdown[];
  filterOptions: AnalyticsFilterOptions;
}

export type AnalyticsErrorCode = "INVALID_ANALYTICS_QUERY";
