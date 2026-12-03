import { describe, expect, it } from "vitest";
import { generateSyntheticDataset } from "../../src/seed/synthetic-data.js";

describe("generateSyntheticDataset", () => {
  it("generates 10,000 deterministic employees and valid related compensation and payroll records", () => {
    const dataset = generateSyntheticDataset();

    expect(dataset.currencies.map((c) => c.code)).toEqual([
      "USD",
      "INR",
      "EUR",
      "GBP",
      "SGD",
      "AED",
      "JPY",
      "KWD",
    ]);
    expect(dataset.fxRates).toHaveLength(7);
    expect(dataset.fxRates.every((rate) => rate.effectiveDate !== "2026-01-15")).toBe(true);
    expect(dataset.salaryComponents.some((component) => component.code === "BASIC")).toBe(true);
    expect(dataset.salaryTemplates).toHaveLength(8);
    expect(dataset.employees).toHaveLength(10_000);
    expect(dataset.employmentPeriods).toHaveLength(10_000);
    expect(dataset.salaryStructures.length).toBeGreaterThan(10_000);
    expect(dataset.salaryStructureComponents.length).toBe(dataset.salaryStructures.length * 8);
    expect(dataset.unpaidLeaveRecords.length).toBeGreaterThan(0);
    expect(dataset.unpaidLeaveEntries.length).toBeGreaterThanOrEqual(dataset.unpaidLeaveRecords.length);
    expect(dataset.payrollRecords.length).toBeGreaterThan(18_000);
    expect(dataset.payrollRecordComponents.length).toBe(dataset.payrollRecords.length * 8);

    const employeeCodes = new Set(dataset.employees.map((e) => e.employeeCode.toUpperCase()));
    const employeeEmails = new Set(dataset.employees.map((e) => e.email.toLowerCase()));
    expect(employeeCodes.size).toBe(10_000);
    expect(employeeEmails.size).toBe(10_000);
    expect(
      dataset.employmentPeriods.every((p) => p.endDate === null || p.endDate >= p.startDate),
    ).toBe(true);
    expect(
      dataset.salaryStructures.every(
        (s) => s.effectiveTo === null || s.effectiveTo >= s.effectiveFrom,
      ),
    ).toBe(true);

    const repeatedSample = generateSyntheticDataset({ employeeCount: 50 });
    expect(dataset.employees.slice(0, 50)).toEqual(repeatedSample.employees);
    expect(
      dataset.payrollRecords.slice(0, repeatedSample.payrollRecords.length),
    ).toEqual(repeatedSample.payrollRecords);
  });

  it("supports smaller employee counts for fast integration tests", () => {
    const sample = generateSyntheticDataset({ employeeCount: 25 });

    expect(sample.employees).toHaveLength(25);
    expect(sample.employmentPeriods).toHaveLength(25);
    expect(sample.salaryStructures.length).toBeGreaterThanOrEqual(25);
    expect(sample.payrollRecords.length).toBeGreaterThan(0);
    expect(
      sample.payrollRecords.every((record) => record.status === "FINALIZED" && record.grossUsd !== null),
    ).toBe(true);
  });
});
