import type { EmploymentType, EmployeeStatus } from "../../employees/domain/employee.types.js";
import {
  compareFractions,
  formatScaledUnits,
  parseDecimalFraction,
  roundHalfUpToUnits,
  type DecimalFraction,
} from "../../salary-calculation/domain/decimal.js";
import type { ComponentCategory } from "../../salary-components/domain/salary-component.types.js";
import type {
  AnalyticsComponentBreakdown,
  AnalyticsDistributionBucket,
  AnalyticsGroupBreakdown,
  AnalyticsMetric,
  AnalyticsMonthlyTrendPoint,
  AnalyticsQuery,
  AnalyticsReport,
  LocalCurrencyTotal,
} from "./analytics.types.js";

export interface AnalyticsComponentRowInput {
  componentCode: string;
  componentName: string;
  category: ComponentCategory;
  calculatedAmountUsd: string | null;
}

export interface AnalyticsRecordRowInput {
  employeeId: string;
  employeeStatus: EmployeeStatus;
  periodYear: number;
  periodMonth: number;
  countrySnapshot: string;
  departmentSnapshot: string;
  employmentTypeSnapshot: EmploymentType;
  currencyCode: string;
  grossAmount: string;
  deductionsAmount: string;
  netAmount: string;
  employerContributionsAmount: string;
  ctcAmount: string;
  grossUsd: string | null;
  deductionsUsd: string | null;
  netUsd: string | null;
  employerContributionsUsd: string | null;
  ctcUsd: string | null;
  components: AnalyticsComponentRowInput[];
}

function addFractions(left: DecimalFraction, right: DecimalFraction): DecimalFraction {
  return {
    numerator: left.numerator * right.denominator + right.numerator * left.denominator,
    denominator: left.denominator * right.denominator,
  };
}

function formatFraction2(fraction: DecimalFraction): string {
  return formatScaledUnits(roundHalfUpToUnits(fraction, 2), 2);
}

function metricUsdValue(row: AnalyticsRecordRowInput, metric: AnalyticsMetric): string | null {
  switch (metric) {
    case "gross":
      return row.grossUsd;
    case "net":
      return row.netUsd;
    case "ctc":
      return row.ctcUsd;
  }
}

export function buildDistributionBuckets(
  sortedMetricFractions: DecimalFraction[],
): AnalyticsDistributionBucket[] {
  if (sortedMetricFractions.length === 0) {
    return [];
  }
  const minFrac = sortedMetricFractions[0]!;
  const maxFrac = sortedMetricFractions[sortedMetricFractions.length - 1]!;
  if (compareFractions(minFrac, maxFrac) === 0) {
    const labelValue = formatFraction2(minFrac);
    return [
      {
        label: `${labelValue} USD`,
        minInclusiveUsd: labelValue,
        maxInclusiveUsd: labelValue,
        count: sortedMetricFractions.length,
      },
    ];
  }

  const bucketCount = 5n;
  const span = {
    numerator: maxFrac.numerator * minFrac.denominator - minFrac.numerator * maxFrac.denominator,
    denominator: maxFrac.denominator * minFrac.denominator,
  };
  const step = {
    numerator: span.numerator,
    denominator: span.denominator * bucketCount,
  };

  const buckets: AnalyticsDistributionBucket[] = [];
  for (let i = 0; i < 5; i += 1) {
    const start = addFractions(minFrac, { numerator: step.numerator * BigInt(i), denominator: step.denominator });
    const end =
      i === 4
        ? maxFrac
        : addFractions(minFrac, { numerator: step.numerator * BigInt(i + 1), denominator: step.denominator });
    buckets.push({
      label: `${formatFraction2(start)} – ${formatFraction2(end)}`,
      minInclusiveUsd: formatFraction2(start),
      maxInclusiveUsd: formatFraction2(end),
      count: 0,
    });
  }

  for (const value of sortedMetricFractions) {
    let placed = false;
    for (let i = 0; i < 4; i += 1) {
      const upper = addFractions(minFrac, {
        numerator: step.numerator * BigInt(i + 1),
        denominator: step.denominator,
      });
      if (compareFractions(value, upper) < 0) {
        buckets[i]!.count += 1;
        placed = true;
        break;
      }
    }
    if (!placed) {
      buckets[4]!.count += 1;
    }
  }

  return buckets;
}

export function aggregateFinalizedRecords(
  allRows: AnalyticsRecordRowInput[],
  query: AnalyticsQuery,
): AnalyticsReport {
  const periodsMap = new Map<string, { periodYear: number; periodMonth: number }>();
  const countriesSet = new Set<string>();
  const departmentsSet = new Set<string>();
  for (const row of allRows) {
    periodsMap.set(`${row.periodYear}-${row.periodMonth}`, {
      periodYear: row.periodYear,
      periodMonth: row.periodMonth,
    });
    countriesSet.add(row.countrySnapshot);
    departmentsSet.add(row.departmentSnapshot);
  }

  const minFilter = query.minSalaryUsd ? parseDecimalFraction(query.minSalaryUsd) : null;
  const maxFilter = query.maxSalaryUsd ? parseDecimalFraction(query.maxSalaryUsd) : null;

  const filtered = allRows.filter((row) => {
    if (query.periodYear !== undefined && row.periodYear !== query.periodYear) {
      return false;
    }
    if (query.periodMonth !== undefined && row.periodMonth !== query.periodMonth) {
      return false;
    }
    if (query.country && row.countrySnapshot !== query.country) {
      return false;
    }
    if (query.department && row.departmentSnapshot !== query.department) {
      return false;
    }
    if (query.employmentType && row.employmentTypeSnapshot !== query.employmentType) {
      return false;
    }
    if (query.employeeStatus && row.employeeStatus !== query.employeeStatus) {
      return false;
    }
    if (minFilter || maxFilter) {
      const val = metricUsdValue(row, query.metric);
      if (val === null) {
        return false;
      }
      const frac = parseDecimalFraction(val);
      if (minFilter && compareFractions(frac, minFilter) < 0) {
        return false;
      }
      if (maxFilter && compareFractions(frac, maxFilter) > 0) {
        return false;
      }
    }
    return true;
  });

  const localMap = new Map<
    string,
    {
      count: number;
      gross: DecimalFraction;
      deductions: DecimalFraction;
      net: DecimalFraction;
      employer: DecimalFraction;
      ctc: DecimalFraction;
    }
  >();
  const ZERO: DecimalFraction = { numerator: 0n, denominator: 1n };

  for (const row of filtered) {
    const entry = localMap.get(row.currencyCode) ?? {
      count: 0,
      gross: ZERO,
      deductions: ZERO,
      net: ZERO,
      employer: ZERO,
      ctc: ZERO,
    };
    entry.count += 1;
    entry.gross = addFractions(entry.gross, parseDecimalFraction(row.grossAmount));
    entry.deductions = addFractions(entry.deductions, parseDecimalFraction(row.deductionsAmount));
    entry.net = addFractions(entry.net, parseDecimalFraction(row.netAmount));
    entry.employer = addFractions(entry.employer, parseDecimalFraction(row.employerContributionsAmount));
    entry.ctc = addFractions(entry.ctc, parseDecimalFraction(row.ctcAmount));
    localMap.set(row.currencyCode, entry);
  }

  const localCurrencyTotals: LocalCurrencyTotal[] = Array.from(localMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([currencyCode, entry]) => ({
      currencyCode,
      recordCount: entry.count,
      grossAmount: formatFraction2(entry.gross),
      deductionsAmount: formatFraction2(entry.deductions),
      netAmount: formatFraction2(entry.net),
      employerContributionsAmount: formatFraction2(entry.employer),
      ctcAmount: formatFraction2(entry.ctc),
    }));

  const usdRows = filtered.filter((row) => metricUsdValue(row, query.metric) !== null);
  const recordsExcludedWithoutFx = filtered.length - usdRows.length;

  let grossSum = ZERO;
  let deductionsSum = ZERO;
  let netSum = ZERO;
  let employerSum = ZERO;
  let ctcSum = ZERO;
  let selectedSum = ZERO;
  const employeeIds = new Set<string>();
  const metricValues: DecimalFraction[] = [];

  for (const row of usdRows) {
    employeeIds.add(row.employeeId);
    const val = parseDecimalFraction(metricUsdValue(row, query.metric)!);
    metricValues.push(val);
    selectedSum = addFractions(selectedSum, val);
    grossSum = addFractions(grossSum, parseDecimalFraction(row.grossUsd!));
    deductionsSum = addFractions(deductionsSum, parseDecimalFraction(row.deductionsUsd!));
    netSum = addFractions(netSum, parseDecimalFraction(row.netUsd!));
    employerSum = addFractions(employerSum, parseDecimalFraction(row.employerContributionsUsd!));
    ctcSum = addFractions(ctcSum, parseDecimalFraction(row.ctcUsd!));
  }

  metricValues.sort(compareFractions);

  const count = usdRows.length;
  const averageUsd =
    count === 0
      ? null
      : formatFraction2({
          numerator: selectedSum.numerator,
          denominator: selectedSum.denominator * BigInt(count),
        });
  const minUsd = count === 0 ? null : formatFraction2(metricValues[0]!);
  const maxUsd = count === 0 ? null : formatFraction2(metricValues[count - 1]!);
  let medianUsd: string | null = null;
  if (count > 0) {
    if (count % 2 === 1) {
      medianUsd = formatFraction2(metricValues[Math.floor(count / 2)]!);
    } else {
      const left = metricValues[count / 2 - 1]!;
      const right = metricValues[count / 2]!;
      const sumMid = addFractions(left, right);
      medianUsd = formatFraction2({ numerator: sumMid.numerator, denominator: sumMid.denominator * 2n });
    }
  }

  const groupByField = (picker: (row: AnalyticsRecordRowInput) => string): AnalyticsGroupBreakdown[] => {
    const groups = new Map<string, { empIds: Set<string>; count: number; total: DecimalFraction }>();
    for (const row of usdRows) {
      const key = picker(row);
      const entry = groups.get(key) ?? { empIds: new Set<string>(), count: 0, total: ZERO };
      entry.empIds.add(row.employeeId);
      entry.count += 1;
      entry.total = addFractions(entry.total, parseDecimalFraction(metricUsdValue(row, query.metric)!));
      groups.set(key, entry);
    }
    return Array.from(groups.entries())
      .map(([key, entry]) => ({
        key,
        headcount: entry.empIds.size,
        recordCount: entry.count,
        totalUsd: formatFraction2(entry.total),
        averageUsd: formatFraction2({
          numerator: entry.total.numerator,
          denominator: entry.total.denominator * BigInt(entry.count),
        }),
      }))
      .sort((a, b) => compareFractions(parseDecimalFraction(b.totalUsd), parseDecimalFraction(a.totalUsd)));
  };

  const componentMap = new Map<
    string,
    { componentCode: string; componentName: string; category: ComponentCategory; count: number; total: DecimalFraction }
  >();
  for (const row of filtered) {
    for (const comp of row.components) {
      if (comp.calculatedAmountUsd === null) {
        continue;
      }
      const key = `${comp.componentCode}::${comp.category}`;
      const entry = componentMap.get(key) ?? {
        componentCode: comp.componentCode,
        componentName: comp.componentName,
        category: comp.category,
        count: 0,
        total: ZERO,
      };
      entry.count += 1;
      entry.total = addFractions(entry.total, parseDecimalFraction(comp.calculatedAmountUsd));
      componentMap.set(key, entry);
    }
  }
  const byComponent: AnalyticsComponentBreakdown[] = Array.from(componentMap.values())
    .map((entry) => ({
      componentCode: entry.componentCode,
      componentName: entry.componentName,
      category: entry.category,
      recordCount: entry.count,
      totalUsd: formatFraction2(entry.total),
    }))
    .sort((a, b) => compareFractions(parseDecimalFraction(b.totalUsd), parseDecimalFraction(a.totalUsd)));

  const trendMap = new Map<
    string,
    {
      periodYear: number;
      periodMonth: number;
      empIds: Set<string>;
      count: number;
      gross: DecimalFraction;
      deductions: DecimalFraction;
      net: DecimalFraction;
      employer: DecimalFraction;
      ctc: DecimalFraction;
      selected: DecimalFraction;
    }
  >();
  for (const row of usdRows) {
    const key = `${row.periodYear}-${String(row.periodMonth).padStart(2, "0")}`;
    const entry = trendMap.get(key) ?? {
      periodYear: row.periodYear,
      periodMonth: row.periodMonth,
      empIds: new Set<string>(),
      count: 0,
      gross: ZERO,
      deductions: ZERO,
      net: ZERO,
      employer: ZERO,
      ctc: ZERO,
      selected: ZERO,
    };
    entry.empIds.add(row.employeeId);
    entry.count += 1;
    entry.gross = addFractions(entry.gross, parseDecimalFraction(row.grossUsd!));
    entry.deductions = addFractions(entry.deductions, parseDecimalFraction(row.deductionsUsd!));
    entry.net = addFractions(entry.net, parseDecimalFraction(row.netUsd!));
    entry.employer = addFractions(entry.employer, parseDecimalFraction(row.employerContributionsUsd!));
    entry.ctc = addFractions(entry.ctc, parseDecimalFraction(row.ctcUsd!));
    entry.selected = addFractions(entry.selected, parseDecimalFraction(metricUsdValue(row, query.metric)!));
    trendMap.set(key, entry);
  }
  const monthlyTrend: AnalyticsMonthlyTrendPoint[] = Array.from(trendMap.values())
    .sort((a, b) => (a.periodYear !== b.periodYear ? a.periodYear - b.periodYear : a.periodMonth - b.periodMonth))
    .map((entry) => ({
      periodYear: entry.periodYear,
      periodMonth: entry.periodMonth,
      headcount: entry.empIds.size,
      recordCount: entry.count,
      grossUsd: formatFraction2(entry.gross),
      deductionsUsd: formatFraction2(entry.deductions),
      netUsd: formatFraction2(entry.net),
      employerContributionsUsd: formatFraction2(entry.employer),
      ctcUsd: formatFraction2(entry.ctc),
      selectedMetricUsd: formatFraction2(entry.selected),
    }));

  return {
    metric: query.metric,
    headcount: employeeIds.size,
    recordCount: count,
    totalFinalizedRecords: filtered.length,
    recordsExcludedWithoutFx,
    totals: {
      grossUsd: formatFraction2(grossSum),
      deductionsUsd: formatFraction2(deductionsSum),
      netUsd: formatFraction2(netSum),
      employerContributionsUsd: formatFraction2(employerSum),
      ctcUsd: formatFraction2(ctcSum),
      selectedMetricUsd: formatFraction2(selectedSum),
    },
    averageUsd,
    medianUsd,
    minUsd,
    maxUsd,
    localCurrencyTotals,
    distribution: buildDistributionBuckets(metricValues),
    monthlyTrend,
    byCountry: groupByField((row) => row.countrySnapshot),
    byDepartment: groupByField((row) => row.departmentSnapshot),
    byComponent,
    filterOptions: {
      periods: Array.from(periodsMap.values()).sort((a, b) =>
        a.periodYear !== b.periodYear ? b.periodYear - a.periodYear : b.periodMonth - a.periodMonth,
      ),
      countries: Array.from(countriesSet).sort((a, b) => a.localeCompare(b)),
      departments: Array.from(departmentsSet).sort((a, b) => a.localeCompare(b)),
    },
  };
}
