import { describe, expect, it } from "vitest";
import {
  calculateEligibleDays,
  computePaydayDate,
  expandLeaveDateRange,
  getDaysInMonth,
  isDateWithinEmploymentPeriod,
  parseLeavePortionHalfDayUnits,
} from "../../src/payroll/domain/payroll-calendar.js";
import { calculateMonthlyPayroll } from "../../src/payroll/domain/payroll-calculator.js";
import { PayrollError } from "../../src/payroll/domain/payroll.errors.js";

describe("payroll calendar and payday rules (FR-06, PD-01, PD-04)", () => {
  it("computes actual calendar days including leap February (AC-06.5)", () => {
    expect(getDaysInMonth(2024, 2)).toBe(29);
    expect(getDaysInMonth(2025, 2)).toBe(28);
    expect(getDaysInMonth(2026, 4)).toBe(30);
    expect(getDaysInMonth(2026, 1)).toBe(31);
  });

  it("calculates inclusive eligible employment days across joining and leaving dates (AC-06.1..06.4, AC-06.8)", () => {
    expect(calculateEligibleDays("2026-04-01", "2026-04-30", "2026-01-15", null)).toBe(30);
    expect(calculateEligibleDays("2026-04-01", "2026-04-30", "2026-04-16", null)).toBe(15);
    expect(calculateEligibleDays("2026-04-01", "2026-04-30", "2026-04-30", null)).toBe(1);
    expect(calculateEligibleDays("2026-04-01", "2026-04-30", "2026-05-01", null)).toBe(0);
    expect(calculateEligibleDays("2026-04-01", "2026-04-30", "2025-06-01", "2026-04-10")).toBe(10);
  });

  it("computes following-month payday dates for days 1..28 including December rollover and rejects 29+ (AC-06.9, AC-06.10, AC-06.15)", () => {
    expect(computePaydayDate(2026, 1, 5)).toBe("2026-02-05");
    expect(computePaydayDate(2026, 12, 5)).toBe("2027-01-05");
    expect(computePaydayDate(2026, 1, 28)).toBe("2026-02-28");
    expect(() => computePaydayDate(2026, 1, 29)).toThrow(PayrollError);
    expect(() => computePaydayDate(2026, 1, 0)).toThrow(PayrollError);
  });

  it("expands valid leave date ranges across month boundaries and rejects invalid dates or reversed ranges (AC-06.22, AC-06.24)", () => {
    expect(expandLeaveDateRange("2026-04-29", "2026-05-02")).toEqual([
      "2026-04-29",
      "2026-04-30",
      "2026-05-01",
      "2026-05-02",
    ]);
    expect(expandLeaveDateRange("2026-04-10", "2026-04-10")).toEqual(["2026-04-10"]);
    expect(() => expandLeaveDateRange("2026-02-30", "2026-03-01")).toThrow(PayrollError);
    expect(() => expandLeaveDateRange("2026-05-02", "2026-04-29")).toThrow(PayrollError);
  });

  it("checks inclusive employment period boundaries and validates 0.5/1 leave portions (BR-70)", () => {
    expect(isDateWithinEmploymentPeriod("2026-04-16", "2026-04-16", "2026-04-20")).toBe(true);
    expect(isDateWithinEmploymentPeriod("2026-04-20", "2026-04-16", "2026-04-20")).toBe(true);
    expect(isDateWithinEmploymentPeriod("2026-04-15", "2026-04-16", null)).toBe(false);
    expect(isDateWithinEmploymentPeriod("2026-04-21", "2026-04-16", "2026-04-20")).toBe(false);

    expect(parseLeavePortionHalfDayUnits("0.5")).toBe(1n);
    expect(parseLeavePortionHalfDayUnits("1")).toBe(2n);
    expect(() => parseLeavePortionHalfDayUnits("0")).toThrow(PayrollError);
    expect(() => parseLeavePortionHalfDayUnits("1.5")).toThrow(PayrollError);
  });
});

describe("monthly payroll proration and FX calculator (FR-06, PD-03, PD-07, PD-08)", () => {
  it("prorates Basic for mid-month joiner 15 of 30 days (AC-06.2)", () => {
    const result = calculateMonthlyPayroll({
      periodYear: 2026,
      periodMonth: 4,
      currencyCode: "USD",
      currencyPrecision: 2,
      eligibleDays: 15,
      calendarDaysInMonth: 30,
      applicableFxRate: { id: null, ratePerUsd: "1" },
      components: [
        {
          code: "BASIC",
          name: "Basic Salary",
          category: "EARNING",
          calculationType: "FIXED",
          percentageBasis: null,
          isProratable: true,
          value: "3000.00",
          sortOrder: 0,
        },
      ],
    });

    expect(result.grossAmount).toBe("1500.00");
    expect(result.netAmount).toBe("1500.00");
    expect(result.ctcAmount).toBe("1500.00");
    expect(result.grossUsd).toBe("1500.00");
  });

  it("pays non-proratable percentage earning using full monthly Basic without proration (AC-06.6, PD-03)", () => {
    const result = calculateMonthlyPayroll({
      periodYear: 2026,
      periodMonth: 4,
      currencyCode: "USD",
      currencyPrecision: 2,
      eligibleDays: 15,
      calendarDaysInMonth: 30,
      applicableFxRate: { id: null, ratePerUsd: "1" },
      components: [
        {
          code: "BASIC",
          name: "Basic Salary",
          category: "EARNING",
          calculationType: "FIXED",
          percentageBasis: null,
          isProratable: true,
          value: "4000.00",
          sortOrder: 0,
        },
        {
          code: "BONUS",
          name: "Retention Bonus",
          category: "EARNING",
          calculationType: "PERCENTAGE",
          percentageBasis: "BASIC",
          isProratable: false,
          value: "10",
          sortOrder: 1,
        },
      ],
    });

    const bonus = result.components.find((c) => c.componentCode === "BONUS");
    expect(bonus?.baseAmount).toBe("4000.00");
    expect(bonus?.calculatedAmount).toBe("400.00");
    expect(result.grossAmount).toBe("2400.00");
  });

  it("uses prorated Basic once for proratable percentage components with no second proration (AC-06.7, BR-49)", () => {
    const result = calculateMonthlyPayroll({
      periodYear: 2026,
      periodMonth: 4,
      currencyCode: "USD",
      currencyPrecision: 2,
      eligibleDays: 15,
      calendarDaysInMonth: 30,
      applicableFxRate: { id: null, ratePerUsd: "1" },
      components: [
        {
          code: "BASIC",
          name: "Basic Salary",
          category: "EARNING",
          calculationType: "FIXED",
          percentageBasis: null,
          isProratable: true,
          value: "4000.00",
          sortOrder: 0,
        },
        {
          code: "HRA",
          name: "House Rent Allowance",
          category: "EARNING",
          calculationType: "PERCENTAGE",
          percentageBasis: "BASIC",
          isProratable: true,
          value: "50",
          sortOrder: 1,
        },
        {
          code: "PF",
          name: "Provident Fund",
          category: "DEDUCTION",
          calculationType: "PERCENTAGE",
          percentageBasis: "BASIC",
          isProratable: true,
          value: "12",
          sortOrder: 2,
        },
        {
          code: "GRATUITY",
          name: "Employer Gratuity",
          category: "EMPLOYER_CONTRIBUTION",
          calculationType: "PERCENTAGE",
          percentageBasis: "GROSS",
          isProratable: true,
          value: "5",
          sortOrder: 3,
        },
      ],
    });

    expect(result.components.find((c) => c.componentCode === "BASIC")?.calculatedAmount).toBe("2000.00");
    expect(result.components.find((c) => c.componentCode === "HRA")?.calculatedAmount).toBe("1000.00");
    expect(result.components.find((c) => c.componentCode === "PF")?.calculatedAmount).toBe("240.00");
    expect(result.components.find((c) => c.componentCode === "GRATUITY")?.calculatedAmount).toBe("150.00");
    expect(result.grossAmount).toBe("3000.00");
    expect(result.deductionsAmount).toBe("240.00");
    expect(result.netAmount).toBe("2760.00");
    expect(result.ctcAmount).toBe("3150.00");
  });

  it("preserves local currency totals with null USD amounts when FX rate is unavailable (AC-07.3, BR-60)", () => {
    const result = calculateMonthlyPayroll({
      periodYear: 2026,
      periodMonth: 1,
      currencyCode: "INR",
      currencyPrecision: 2,
      eligibleDays: 31,
      calendarDaysInMonth: 31,
      applicableFxRate: null,
      components: [
        {
          code: "BASIC",
          name: "Basic Salary",
          category: "EARNING",
          calculationType: "FIXED",
          percentageBasis: null,
          isProratable: true,
          value: "85000.00",
          sortOrder: 0,
        },
      ],
    });

    expect(result.grossAmount).toBe("85000.00");
    expect(result.appliedFxRate).toBeNull();
    expect(result.fxRateId).toBeNull();
    expect(result.grossUsd).toBeNull();
    expect(result.netUsd).toBeNull();
    expect(result.components[0]?.calculatedAmountUsd).toBeNull();
  });

  it("rejects when fixed non-proratable deduction exceeds prorated gross (BR-37, BR-38)", () => {
    expect(() =>
      calculateMonthlyPayroll({
        periodYear: 2026,
        periodMonth: 4,
        currencyCode: "USD",
        currencyPrecision: 2,
        eligibleDays: 5,
        calendarDaysInMonth: 30,
        applicableFxRate: { id: null, ratePerUsd: "1" },
        components: [
          {
            code: "BASIC",
            name: "Basic Salary",
            category: "EARNING",
            calculationType: "FIXED",
            percentageBasis: null,
            isProratable: true,
            value: "3000.00",
            sortOrder: 0,
          },
          {
            code: "LOAN",
            name: "Loan Recovery",
            category: "DEDUCTION",
            calculationType: "FIXED",
            percentageBasis: null,
            isProratable: false,
            value: "1000.00",
            sortOrder: 1,
          },
        ],
      }),
    ).toThrow(PayrollError);
  });

  it("deducts full and half-day unpaid leave from proratable components while preserving non-proratable components (AC-06.18, AC-06.19, PD-12)", () => {
    const result = calculateMonthlyPayroll({
      periodYear: 2026,
      periodMonth: 4,
      currencyCode: "USD",
      currencyPrecision: 2,
      eligibleDays: 30,
      unpaidLeaveDays: "1.5",
      calendarDaysInMonth: 30,
      applicableFxRate: { id: null, ratePerUsd: "1" },
      components: [
        {
          code: "BASIC",
          name: "Basic Salary",
          category: "EARNING",
          calculationType: "FIXED",
          percentageBasis: null,
          isProratable: true,
          value: "3000.00",
          sortOrder: 0,
        },
        {
          code: "BONUS",
          name: "Retention Bonus",
          category: "EARNING",
          calculationType: "FIXED",
          percentageBasis: null,
          isProratable: false,
          value: "500.00",
          sortOrder: 1,
        },
        {
          code: "PF",
          name: "Provident Fund",
          category: "DEDUCTION",
          calculationType: "PERCENTAGE",
          percentageBasis: "BASIC",
          isProratable: true,
          value: "10",
          sortOrder: 2,
        },
      ],
    });

    expect(result.unpaidLeaveDays).toBe("1.5");
    expect(result.paidDays).toBe("28.5");
    expect(result.components.find((c) => c.componentCode === "BASIC")?.calculatedAmount).toBe("2850.00");
    expect(result.components.find((c) => c.componentCode === "BONUS")?.calculatedAmount).toBe("500.00");
    expect(result.components.find((c) => c.componentCode === "PF")?.calculatedAmount).toBe("285.00");
    expect(result.grossAmount).toBe("3350.00");
    expect(result.deductionsAmount).toBe("285.00");
    expect(result.netAmount).toBe("3065.00");
  });

  it("combines mid-month joining proration with unpaid leave days (AC-06.20, PD-12)", () => {
    const result = calculateMonthlyPayroll({
      periodYear: 2026,
      periodMonth: 4,
      currencyCode: "USD",
      currencyPrecision: 2,
      eligibleDays: 15,
      unpaidLeaveDays: "3",
      calendarDaysInMonth: 30,
      applicableFxRate: { id: null, ratePerUsd: "1" },
      components: [
        {
          code: "BASIC",
          name: "Basic Salary",
          category: "EARNING",
          calculationType: "FIXED",
          percentageBasis: null,
          isProratable: true,
          value: "3000.00",
          sortOrder: 0,
        },
      ],
    });

    expect(result.unpaidLeaveDays).toBe("3");
    expect(result.paidDays).toBe("12");
    expect(result.grossAmount).toBe("1200.00");
    expect(result.netAmount).toBe("1200.00");
  });

  it("produces zero across all components including non-proratable components when paid days equal zero (AC-06.21, BR-73)", () => {
    const result = calculateMonthlyPayroll({
      periodYear: 2026,
      periodMonth: 4,
      currencyCode: "USD",
      currencyPrecision: 2,
      eligibleDays: 30,
      unpaidLeaveDays: "30",
      calendarDaysInMonth: 30,
      applicableFxRate: { id: null, ratePerUsd: "1" },
      components: [
        {
          code: "BASIC",
          name: "Basic Salary",
          category: "EARNING",
          calculationType: "FIXED",
          percentageBasis: null,
          isProratable: true,
          value: "3000.00",
          sortOrder: 0,
        },
        {
          code: "ALLOWANCE",
          name: "Fixed Allowance",
          category: "EARNING",
          calculationType: "FIXED",
          percentageBasis: null,
          isProratable: false,
          value: "500.00",
          sortOrder: 1,
        },
        {
          code: "LOAN",
          name: "Loan Recovery",
          category: "DEDUCTION",
          calculationType: "FIXED",
          percentageBasis: null,
          isProratable: false,
          value: "200.00",
          sortOrder: 2,
        },
        {
          code: "GRATUITY",
          name: "Employer Gratuity",
          category: "EMPLOYER_CONTRIBUTION",
          calculationType: "FIXED",
          percentageBasis: null,
          isProratable: false,
          value: "150.00",
          sortOrder: 3,
        },
      ],
    });

    expect(result.paidDays).toBe("0");
    expect(result.grossAmount).toBe("0.00");
    expect(result.deductionsAmount).toBe("0.00");
    expect(result.netAmount).toBe("0.00");
    expect(result.employerContributionsAmount).toBe("0.00");
    expect(result.ctcAmount).toBe("0.00");
    expect(result.grossUsd).toBe("0.00");
    expect(result.components.every((c) => c.calculatedAmount === "0.00")).toBe(true);
  });

  it("rejects negative, non-half-day, or excessive unpaid leave days (AC-06.22, BR-70, BR-71)", () => {
    for (const invalidDays of ["-0.5", "1.25", "31"]) {
      expect(() =>
        calculateMonthlyPayroll({
          periodYear: 2026,
          periodMonth: 4,
          currencyCode: "USD",
          currencyPrecision: 2,
          eligibleDays: 30,
          unpaidLeaveDays: invalidDays,
          calendarDaysInMonth: 30,
          applicableFxRate: { id: null, ratePerUsd: "1" },
          components: [
            {
              code: "BASIC",
              name: "Basic Salary",
              category: "EARNING",
              calculationType: "FIXED",
              percentageBasis: null,
              isProratable: true,
              value: "3000.00",
              sortOrder: 0,
            },
          ],
        }),
      ).toThrow(PayrollError);
    }
  });
});
