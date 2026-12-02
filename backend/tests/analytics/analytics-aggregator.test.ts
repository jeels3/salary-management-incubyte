import { describe, expect, it } from "vitest";
import { aggregateFinalizedRecords } from "../../src/analytics/domain/analytics-aggregator.js";

describe("salary analytics aggregator (FR-08, PD-09, AC-08.1..08.9)", () => {
  it("calculates totals, average, and even-count median accurately (AC-08.1..08.3)", () => {
    const report = aggregateFinalizedRecords(
      [
        {
          employeeId: "e1",
          employeeStatus: "ACTIVE",
          periodYear: 2026,
          periodMonth: 1,
          countrySnapshot: "United States",
          departmentSnapshot: "Engineering",
          employmentTypeSnapshot: "FULL_TIME",
          currencyCode: "USD",
          grossAmount: "1000",
          deductionsAmount: "100",
          netAmount: "900",
          employerContributionsAmount: "50",
          ctcAmount: "1050",
          grossUsd: "1000",
          deductionsUsd: "100",
          netUsd: "900",
          employerContributionsUsd: "50",
          ctcUsd: "1050",
          components: [
            { componentCode: "BASIC", componentName: "Basic", category: "EARNING", calculatedAmountUsd: "1000" },
          ],
        },
        {
          employeeId: "e2",
          employeeStatus: "ACTIVE",
          periodYear: 2026,
          periodMonth: 1,
          countrySnapshot: "India",
          departmentSnapshot: "Engineering",
          employmentTypeSnapshot: "FULL_TIME",
          currencyCode: "INR",
          grossAmount: "170000",
          deductionsAmount: "17000",
          netAmount: "153000",
          employerContributionsAmount: "8500",
          ctcAmount: "178500",
          grossUsd: "2000",
          deductionsUsd: "200",
          netUsd: "1800",
          employerContributionsUsd: "100",
          ctcUsd: "2100",
          components: [
            { componentCode: "BASIC", componentName: "Basic", category: "EARNING", calculatedAmountUsd: "2000" },
          ],
        },
        {
          employeeId: "e3",
          employeeStatus: "ACTIVE",
          periodYear: 2026,
          periodMonth: 1,
          countrySnapshot: "Germany",
          departmentSnapshot: "Finance",
          employmentTypeSnapshot: "FULL_TIME",
          currencyCode: "EUR",
          grossAmount: "2700",
          deductionsAmount: "270",
          netAmount: "2430",
          employerContributionsAmount: "135",
          ctcAmount: "2835",
          grossUsd: "3000",
          deductionsUsd: "300",
          netUsd: "2700",
          employerContributionsUsd: "150",
          ctcUsd: "3150",
          components: [
            { componentCode: "BASIC", componentName: "Basic", category: "EARNING", calculatedAmountUsd: "3000" },
          ],
        },
      ],
      { metric: "gross" },
    );

    expect(report.totals.grossUsd).toBe("6000.00");
    expect(report.totals.selectedMetricUsd).toBe("6000.00");
    expect(report.averageUsd).toBe("2000.00");
    expect(report.medianUsd).toBe("2000.00");
    expect(report.minUsd).toBe("1000.00");
    expect(report.maxUsd).toBe("3000.00");

    const fourItems = aggregateFinalizedRecords(
      [
        {
          employeeId: "e1",
          employeeStatus: "ACTIVE",
          periodYear: 2026,
          periodMonth: 1,
          countrySnapshot: "US",
          departmentSnapshot: "Eng",
          employmentTypeSnapshot: "FULL_TIME",
          currencyCode: "USD",
          grossAmount: "1000",
          deductionsAmount: "0",
          netAmount: "1000",
          employerContributionsAmount: "0",
          ctcAmount: "1000",
          grossUsd: "1000",
          deductionsUsd: "0",
          netUsd: "1000",
          employerContributionsUsd: "0",
          ctcUsd: "1000",
          components: [],
        },
        {
          employeeId: "e2",
          employeeStatus: "ACTIVE",
          periodYear: 2026,
          periodMonth: 1,
          countrySnapshot: "US",
          departmentSnapshot: "Eng",
          employmentTypeSnapshot: "FULL_TIME",
          currencyCode: "USD",
          grossAmount: "2000",
          deductionsAmount: "0",
          netAmount: "2000",
          employerContributionsAmount: "0",
          ctcAmount: "2000",
          grossUsd: "2000",
          deductionsUsd: "0",
          netUsd: "2000",
          employerContributionsUsd: "0",
          ctcUsd: "2000",
          components: [],
        },
        {
          employeeId: "e3",
          employeeStatus: "ACTIVE",
          periodYear: 2026,
          periodMonth: 1,
          countrySnapshot: "US",
          departmentSnapshot: "Eng",
          employmentTypeSnapshot: "FULL_TIME",
          currencyCode: "USD",
          grossAmount: "3000",
          deductionsAmount: "0",
          netAmount: "3000",
          employerContributionsAmount: "0",
          ctcAmount: "3000",
          grossUsd: "3000",
          deductionsUsd: "0",
          netUsd: "3000",
          employerContributionsUsd: "0",
          ctcUsd: "3000",
          components: [],
        },
        {
          employeeId: "e4",
          employeeStatus: "ACTIVE",
          periodYear: 2026,
          periodMonth: 1,
          countrySnapshot: "US",
          departmentSnapshot: "Eng",
          employmentTypeSnapshot: "FULL_TIME",
          currencyCode: "USD",
          grossAmount: "4000",
          deductionsAmount: "0",
          netAmount: "4000",
          employerContributionsAmount: "0",
          ctcAmount: "4000",
          grossUsd: "4000",
          deductionsUsd: "0",
          netUsd: "4000",
          employerContributionsUsd: "0",
          ctcUsd: "4000",
          components: [],
        },
      ],
      { metric: "gross" },
    );
    expect(fourItems.medianUsd).toBe("2500.00");
  });

  it("returns zero counts/totals and null average/median/min/max on empty datasets (BR-62, AC-08.6)", () => {
    const empty = aggregateFinalizedRecords([], { metric: "gross" });
    expect(empty.headcount).toBe(0);
    expect(empty.recordCount).toBe(0);
    expect(empty.totals.grossUsd).toBe("0.00");
    expect(empty.totals.selectedMetricUsd).toBe("0.00");
    expect(empty.averageUsd).toBeNull();
    expect(empty.medianUsd).toBeNull();
    expect(empty.minUsd).toBeNull();
    expect(empty.maxUsd).toBeNull();
    expect(empty.distribution).toEqual([]);
    expect(empty.byCountry).toEqual([]);
  });

  it("honors explicit net and ctc metrics and excludes records missing FX from USD math (AC-08.9, BR-60)", () => {
    const rows = [
      {
        employeeId: "e1",
        employeeStatus: "ACTIVE" as const,
        periodYear: 2026,
        periodMonth: 1,
        countrySnapshot: "US",
        departmentSnapshot: "Eng",
        employmentTypeSnapshot: "FULL_TIME" as const,
        currencyCode: "USD",
        grossAmount: "2000",
        deductionsAmount: "200",
        netAmount: "1800",
        employerContributionsAmount: "300",
        ctcAmount: "2300",
        grossUsd: "2000",
        deductionsUsd: "200",
        netUsd: "1800",
        employerContributionsUsd: "300",
        ctcUsd: "2300",
        components: [],
      },
      {
        employeeId: "e2",
        employeeStatus: "ACTIVE" as const,
        periodYear: 2026,
        periodMonth: 1,
        countrySnapshot: "Japan",
        departmentSnapshot: "Eng",
        employmentTypeSnapshot: "FULL_TIME" as const,
        currencyCode: "JPY",
        grossAmount: "300000",
        deductionsAmount: "30000",
        netAmount: "270000",
        employerContributionsAmount: "15000",
        ctcAmount: "315000",
        grossUsd: null,
        deductionsUsd: null,
        netUsd: null,
        employerContributionsUsd: null,
        ctcUsd: null,
        components: [],
      },
    ];

    const netReport = aggregateFinalizedRecords(rows, { metric: "net" });
    expect(netReport.totals.selectedMetricUsd).toBe("1800.00");
    expect(netReport.recordsExcludedWithoutFx).toBe(1);
    expect(netReport.localCurrencyTotals).toHaveLength(2);

    const ctcReport = aggregateFinalizedRecords(rows, { metric: "ctc" });
    expect(ctcReport.totals.selectedMetricUsd).toBe("2300.00");
  });
});
