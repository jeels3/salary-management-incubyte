import { z } from "zod";

export const analyticsMetricSchema = z.enum(["gross", "net", "ctc"]);

export const analyticsGroupSchema = z.object({
  key: z.string(),
  headcount: z.number().int(),
  recordCount: z.number().int(),
  totalUsd: z.string(),
  averageUsd: z.string(),
});

export const analyticsComponentSchema = z.object({
  componentCode: z.string(),
  componentName: z.string(),
  category: z.enum(["EARNING", "DEDUCTION", "EMPLOYER_CONTRIBUTION"]),
  recordCount: z.number().int(),
  totalUsd: z.string(),
});

export const analyticsDistributionBucketSchema = z.object({
  label: z.string(),
  minInclusiveUsd: z.string(),
  maxInclusiveUsd: z.string(),
  count: z.number().int(),
});

export const analyticsTrendSchema = z.object({
  periodYear: z.number().int(),
  periodMonth: z.number().int(),
  headcount: z.number().int(),
  recordCount: z.number().int(),
  grossUsd: z.string(),
  deductionsUsd: z.string(),
  netUsd: z.string(),
  employerContributionsUsd: z.string(),
  ctcUsd: z.string(),
  selectedMetricUsd: z.string(),
});

export const localCurrencyTotalSchema = z.object({
  currencyCode: z.string(),
  recordCount: z.number().int(),
  grossAmount: z.string(),
  deductionsAmount: z.string(),
  netAmount: z.string(),
  employerContributionsAmount: z.string(),
  ctcAmount: z.string(),
});

export const salaryAnalyticsReportSchema = z.object({
  metric: analyticsMetricSchema,
  headcount: z.number().int(),
  recordCount: z.number().int(),
  totalFinalizedRecords: z.number().int(),
  recordsExcludedWithoutFx: z.number().int(),
  totals: z.object({
    grossUsd: z.string(),
    deductionsUsd: z.string(),
    netUsd: z.string(),
    employerContributionsUsd: z.string(),
    ctcUsd: z.string(),
    selectedMetricUsd: z.string(),
  }),
  averageUsd: z.string().nullable(),
  medianUsd: z.string().nullable(),
  minUsd: z.string().nullable(),
  maxUsd: z.string().nullable(),
  localCurrencyTotals: z.array(localCurrencyTotalSchema),
  distribution: z.array(analyticsDistributionBucketSchema),
  monthlyTrend: z.array(analyticsTrendSchema),
  byCountry: z.array(analyticsGroupSchema),
  byDepartment: z.array(analyticsGroupSchema),
  byComponent: z.array(analyticsComponentSchema),
  filterOptions: z.object({
    periods: z.array(z.object({ periodYear: z.number().int(), periodMonth: z.number().int() })),
    countries: z.array(z.string()),
    departments: z.array(z.string()),
  }),
});

export const salaryAnalyticsResponseSchema = z.object({
  data: salaryAnalyticsReportSchema,
});

export type AnalyticsMetric = z.infer<typeof analyticsMetricSchema>;
export type SalaryAnalyticsReport = z.infer<typeof salaryAnalyticsReportSchema>;
