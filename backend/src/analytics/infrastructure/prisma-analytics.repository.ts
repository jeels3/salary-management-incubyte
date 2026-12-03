import { Prisma, type PrismaClient } from "../../generated/prisma/client.js";
import { parseDecimalFraction } from "../../salary-calculation/domain/decimal.js";
import type { ComponentCategory } from "../../salary-components/domain/salary-component.types.js";
import { buildDistributionBuckets } from "../domain/analytics-aggregator.js";
import type { AnalyticsRepository } from "../domain/analytics.repository.js";
import type { AnalyticsMetric, AnalyticsQuery, AnalyticsReport } from "../domain/analytics.types.js";

type AnalyticsDatabaseClient = Pick<PrismaClient, "$queryRaw">;

interface SummaryRow {
  total_finalized: bigint;
  usd_count: bigint;
  headcount: bigint;
  gross_usd: string;
  deductions_usd: string;
  net_usd: string;
  employer_contributions_usd: string;
  ctc_usd: string;
  selected_total_usd: string;
  average_usd: string | null;
  median_usd: string | null;
  min_usd: string | null;
  max_usd: string | null;
}

interface LocalCurrencyRow {
  currency_code: string;
  record_count: bigint;
  gross_amount: string;
  deductions_amount: string;
  net_amount: string;
  employer_contributions_amount: string;
  ctc_amount: string;
}

interface GroupRow {
  group_key: string;
  headcount: bigint;
  record_count: bigint;
  total_usd: string;
  average_usd: string;
}

interface ComponentRow {
  component_code: string;
  component_name: string;
  category: ComponentCategory;
  record_count: bigint;
  total_usd: string;
}

interface TrendRow {
  period_year: number;
  period_month: number;
  headcount: bigint;
  record_count: bigint;
  gross_usd: string;
  deductions_usd: string;
  net_usd: string;
  employer_contributions_usd: string;
  ctc_usd: string;
  selected_metric_usd: string;
}

interface BucketRow {
  bucket: number;
  count: bigint;
}

interface PeriodOptionRow {
  period_year: number;
  period_month: number;
}

interface StringOptionRow {
  value: string;
}

function resolveMetricColumn(metric: AnalyticsMetric): Prisma.Sql {
  switch (metric) {
    case "gross":
      return Prisma.raw("pr.gross_usd");
    case "net":
      return Prisma.raw("pr.net_usd");
    case "ctc":
      return Prisma.raw("pr.ctc_usd");
  }
}

function buildWhereSql(query: AnalyticsQuery, metricCol: Prisma.Sql): Prisma.Sql {
  const conditions: Prisma.Sql[] = [Prisma.sql`pr.status = 'FINALIZED'::"PayrollStatus"`];

  if (query.periodYear !== undefined) {
    conditions.push(Prisma.sql`pr.period_year = ${query.periodYear}`);
  }
  if (query.periodMonth !== undefined) {
    conditions.push(Prisma.sql`pr.period_month = ${query.periodMonth}`);
  }
  if (query.country) {
    conditions.push(Prisma.sql`pr.country_snapshot = ${query.country}`);
  }
  if (query.department) {
    conditions.push(Prisma.sql`pr.department_snapshot = ${query.department}`);
  }
  if (query.employmentType) {
    conditions.push(Prisma.sql`pr.employment_type_snapshot = ${query.employmentType}::"EmploymentType"`);
  }
  if (query.employeeStatus) {
    conditions.push(Prisma.sql`e.status = ${query.employeeStatus}::"EmployeeStatus"`);
  }
  if (query.minSalaryUsd) {
    conditions.push(Prisma.sql`${metricCol} >= ${query.minSalaryUsd}::numeric`);
  }
  if (query.maxSalaryUsd) {
    conditions.push(Prisma.sql`${metricCol} <= ${query.maxSalaryUsd}::numeric`);
  }

  return Prisma.join(conditions, " AND ");
}

export class PrismaAnalyticsRepository implements AnalyticsRepository {
  constructor(private readonly database: AnalyticsDatabaseClient) {}

  async queryReport(query: AnalyticsQuery): Promise<AnalyticsReport> {
    const metricCol = resolveMetricColumn(query.metric);
    const whereSql = buildWhereSql(query, metricCol);
    const usdWhereSql = Prisma.sql`${whereSql} AND ${metricCol} IS NOT NULL`;

    const [
      summaryRows,
      localRows,
      countryRows,
      departmentRows,
      componentRows,
      trendRows,
      periodOptions,
      countryOptions,
      departmentOptions,
    ] = await Promise.all([
      this.database.$queryRaw<SummaryRow[]>(Prisma.sql`
        SELECT
          COUNT(*)::bigint AS total_finalized,
          COUNT(${metricCol})::bigint AS usd_count,
          COUNT(DISTINCT CASE WHEN ${metricCol} IS NOT NULL THEN pr.employee_id END)::bigint AS headcount,
          ROUND(COALESCE(SUM(CASE WHEN ${metricCol} IS NOT NULL THEN pr.gross_usd ELSE 0 END), 0), 2)::text AS gross_usd,
          ROUND(COALESCE(SUM(CASE WHEN ${metricCol} IS NOT NULL THEN pr.deductions_usd ELSE 0 END), 0), 2)::text AS deductions_usd,
          ROUND(COALESCE(SUM(CASE WHEN ${metricCol} IS NOT NULL THEN pr.net_usd ELSE 0 END), 0), 2)::text AS net_usd,
          ROUND(COALESCE(SUM(CASE WHEN ${metricCol} IS NOT NULL THEN pr.employer_contributions_usd ELSE 0 END), 0), 2)::text AS employer_contributions_usd,
          ROUND(COALESCE(SUM(CASE WHEN ${metricCol} IS NOT NULL THEN pr.ctc_usd ELSE 0 END), 0), 2)::text AS ctc_usd,
          ROUND(COALESCE(SUM(${metricCol}), 0), 2)::text AS selected_total_usd,
          ROUND(AVG(${metricCol})::numeric, 2)::text AS average_usd,
          ROUND((PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY ${metricCol}))::numeric, 2)::text AS median_usd,
          ROUND(MIN(${metricCol}), 2)::text AS min_usd,
          ROUND(MAX(${metricCol}), 2)::text AS max_usd
        FROM payroll_records pr
        INNER JOIN employees e ON e.id = pr.employee_id
        WHERE ${whereSql}
      `),
      this.database.$queryRaw<LocalCurrencyRow[]>(Prisma.sql`
        SELECT
          pr.currency_code,
          COUNT(*)::bigint AS record_count,
          ROUND(COALESCE(SUM(pr.gross_amount), 0), 2)::text AS gross_amount,
          ROUND(COALESCE(SUM(pr.deductions_amount), 0), 2)::text AS deductions_amount,
          ROUND(COALESCE(SUM(pr.net_amount), 0), 2)::text AS net_amount,
          ROUND(COALESCE(SUM(pr.employer_contributions_amount), 0), 2)::text AS employer_contributions_amount,
          ROUND(COALESCE(SUM(pr.ctc_amount), 0), 2)::text AS ctc_amount
        FROM payroll_records pr
        INNER JOIN employees e ON e.id = pr.employee_id
        WHERE ${whereSql}
        GROUP BY pr.currency_code
        ORDER BY pr.currency_code ASC
      `),
      this.database.$queryRaw<GroupRow[]>(Prisma.sql`
        SELECT
          pr.country_snapshot AS group_key,
          COUNT(DISTINCT pr.employee_id)::bigint AS headcount,
          COUNT(*)::bigint AS record_count,
          ROUND(SUM(${metricCol}), 2)::text AS total_usd,
          ROUND(AVG(${metricCol})::numeric, 2)::text AS average_usd
        FROM payroll_records pr
        INNER JOIN employees e ON e.id = pr.employee_id
        WHERE ${usdWhereSql}
        GROUP BY pr.country_snapshot
        ORDER BY SUM(${metricCol}) DESC, pr.country_snapshot ASC
      `),
      this.database.$queryRaw<GroupRow[]>(Prisma.sql`
        SELECT
          pr.department_snapshot AS group_key,
          COUNT(DISTINCT pr.employee_id)::bigint AS headcount,
          COUNT(*)::bigint AS record_count,
          ROUND(SUM(${metricCol}), 2)::text AS total_usd,
          ROUND(AVG(${metricCol})::numeric, 2)::text AS average_usd
        FROM payroll_records pr
        INNER JOIN employees e ON e.id = pr.employee_id
        WHERE ${usdWhereSql}
        GROUP BY pr.department_snapshot
        ORDER BY SUM(${metricCol}) DESC, pr.department_snapshot ASC
      `),
      this.database.$queryRaw<ComponentRow[]>(Prisma.sql`
        SELECT
          prc.component_code,
          MIN(prc.component_name) AS component_name,
          prc.category,
          COUNT(*)::bigint AS record_count,
          ROUND(SUM(prc.calculated_amount_usd), 2)::text AS total_usd
        FROM payroll_record_components prc
        INNER JOIN payroll_records pr ON pr.id = prc.payroll_record_id
        INNER JOIN employees e ON e.id = pr.employee_id
        WHERE ${whereSql} AND prc.calculated_amount_usd IS NOT NULL
        GROUP BY prc.component_code, prc.category
        ORDER BY SUM(prc.calculated_amount_usd) DESC, prc.component_code ASC
      `),
      this.database.$queryRaw<TrendRow[]>(Prisma.sql`
        SELECT
          pr.period_year,
          pr.period_month,
          COUNT(DISTINCT pr.employee_id)::bigint AS headcount,
          COUNT(*)::bigint AS record_count,
          ROUND(SUM(pr.gross_usd), 2)::text AS gross_usd,
          ROUND(SUM(pr.deductions_usd), 2)::text AS deductions_usd,
          ROUND(SUM(pr.net_usd), 2)::text AS net_usd,
          ROUND(SUM(pr.employer_contributions_usd), 2)::text AS employer_contributions_usd,
          ROUND(SUM(pr.ctc_usd), 2)::text AS ctc_usd,
          ROUND(SUM(${metricCol}), 2)::text AS selected_metric_usd
        FROM payroll_records pr
        INNER JOIN employees e ON e.id = pr.employee_id
        WHERE ${usdWhereSql}
        GROUP BY pr.period_year, pr.period_month
        ORDER BY pr.period_year ASC, pr.period_month ASC
      `),
      this.database.$queryRaw<PeriodOptionRow[]>(Prisma.sql`
        SELECT DISTINCT pr.period_year, pr.period_month
        FROM payroll_records pr
        WHERE pr.status = 'FINALIZED'::"PayrollStatus"
        ORDER BY pr.period_year DESC, pr.period_month DESC
      `),
      this.database.$queryRaw<StringOptionRow[]>(Prisma.sql`
        SELECT DISTINCT pr.country_snapshot AS value
        FROM payroll_records pr
        WHERE pr.status = 'FINALIZED'::"PayrollStatus"
        ORDER BY pr.country_snapshot ASC
      `),
      this.database.$queryRaw<StringOptionRow[]>(Prisma.sql`
        SELECT DISTINCT pr.department_snapshot AS value
        FROM payroll_records pr
        WHERE pr.status = 'FINALIZED'::"PayrollStatus"
        ORDER BY pr.department_snapshot ASC
      `),
    ]);

    const summary = summaryRows[0];
    const totalFinalizedRecords = Number(summary?.total_finalized ?? 0n);
    const recordCount = Number(summary?.usd_count ?? 0n);
    const headcount = Number(summary?.headcount ?? 0n);

    let distribution = [] as AnalyticsReport["distribution"];
    if (recordCount > 0 && summary?.min_usd !== null && summary?.max_usd !== null) {
      const templateBuckets = buildDistributionBuckets([
        parseDecimalFraction(summary.min_usd),
        parseDecimalFraction(summary.max_usd),
      ]);
      if (templateBuckets.length === 1) {
        distribution = [{ ...templateBuckets[0]!, count: recordCount }];
      } else {
        const bucketRows = await this.database.$queryRaw<BucketRow[]>(Prisma.sql`
          SELECT
            LEAST(
              5,
              GREATEST(
                1,
                FLOOR(((${metricCol} - ${summary.min_usd}::numeric) / (${summary.max_usd}::numeric - ${summary.min_usd}::numeric)) * 5)::int + 1
              )
            ) AS bucket,
            COUNT(*)::bigint AS count
          FROM payroll_records pr
          INNER JOIN employees e ON e.id = pr.employee_id
          WHERE ${usdWhereSql}
          GROUP BY bucket
          ORDER BY bucket ASC
        `);
        const countByBucket = new Map(bucketRows.map((row) => [Number(row.bucket), Number(row.count)]));
        distribution = templateBuckets.map((bucket, index) => ({
          ...bucket,
          count: countByBucket.get(index + 1) ?? 0,
        }));
      }
    }

    return {
      metric: query.metric,
      headcount,
      recordCount,
      totalFinalizedRecords,
      recordsExcludedWithoutFx: totalFinalizedRecords - recordCount,
      totals: {
        grossUsd: summary?.gross_usd ?? "0.00",
        deductionsUsd: summary?.deductions_usd ?? "0.00",
        netUsd: summary?.net_usd ?? "0.00",
        employerContributionsUsd: summary?.employer_contributions_usd ?? "0.00",
        ctcUsd: summary?.ctc_usd ?? "0.00",
        selectedMetricUsd: summary?.selected_total_usd ?? "0.00",
      },
      averageUsd: recordCount === 0 ? null : (summary?.average_usd ?? null),
      medianUsd: recordCount === 0 ? null : (summary?.median_usd ?? null),
      minUsd: recordCount === 0 ? null : (summary?.min_usd ?? null),
      maxUsd: recordCount === 0 ? null : (summary?.max_usd ?? null),
      localCurrencyTotals: localRows.map((row) => ({
        currencyCode: row.currency_code,
        recordCount: Number(row.record_count),
        grossAmount: row.gross_amount,
        deductionsAmount: row.deductions_amount,
        netAmount: row.net_amount,
        employerContributionsAmount: row.employer_contributions_amount,
        ctcAmount: row.ctc_amount,
      })),
      distribution,
      monthlyTrend: trendRows.map((row) => ({
        periodYear: row.period_year,
        periodMonth: row.period_month,
        headcount: Number(row.headcount),
        recordCount: Number(row.record_count),
        grossUsd: row.gross_usd,
        deductionsUsd: row.deductions_usd,
        netUsd: row.net_usd,
        employerContributionsUsd: row.employer_contributions_usd,
        ctcUsd: row.ctc_usd,
        selectedMetricUsd: row.selected_metric_usd,
      })),
      byCountry: countryRows.map((row) => ({
        key: row.group_key,
        headcount: Number(row.headcount),
        recordCount: Number(row.record_count),
        totalUsd: row.total_usd,
        averageUsd: row.average_usd,
      })),
      byDepartment: departmentRows.map((row) => ({
        key: row.group_key,
        headcount: Number(row.headcount),
        recordCount: Number(row.record_count),
        totalUsd: row.total_usd,
        averageUsd: row.average_usd,
      })),
      byComponent: componentRows.map((row) => ({
        componentCode: row.component_code,
        componentName: row.component_name,
        category: row.category,
        recordCount: Number(row.record_count),
        totalUsd: row.total_usd,
      })),
      filterOptions: {
        periods: periodOptions.map((row) => ({
          periodYear: row.period_year,
          periodMonth: row.period_month,
        })),
        countries: countryOptions.map((row) => row.value),
        departments: departmentOptions.map((row) => row.value),
      },
    };
  }
}
