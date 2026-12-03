import { describe, expect, it } from "vitest";
import { PayrollService } from "../../src/payroll/application/payroll.service.js";
import { PayrollError } from "../../src/payroll/domain/payroll.errors.js";
import type { PayrollEligibleEmployeeContext } from "../../src/payroll/domain/payroll.repository.js";
import { buildSalarySlip } from "../../src/payroll/domain/salary-slip.js";
import { PdfkitSalarySlipRenderer } from "../../src/payroll/infrastructure/pdfkit-salary-slip-renderer.js";
import { InMemoryPayrollRepository } from "../support/payroll.js";

function createEmployeeContext(): PayrollEligibleEmployeeContext {
  return {
    employee: {
      id: "11111111-1111-4111-8111-111111111111",
      employeeCode: "EMP-001",
      fullName: "Asha Rao",
      country: "India",
      department: "Engineering",
      jobTitle: "Senior Engineer",
      employmentType: "FULL_TIME",
    },
    employmentPeriod: {
      id: "22222222-2222-4222-8222-222222222222",
      startDate: "2026-01-01",
      endDate: null,
    },
    salaryStructure: {
      id: "33333333-3333-4333-8333-333333333333",
      currencyCode: "INR",
      currencyPrecision: 2,
      components: [
        {
          code: "BASIC",
          name: "Basic Salary",
          category: "EARNING",
          calculationType: "FIXED",
          percentageBasis: null,
          isProratable: true,
          value: "100000.00",
          sortOrder: 0,
        },
        {
          code: "HRA",
          name: "House Rent Allowance",
          category: "EARNING",
          calculationType: "PERCENTAGE",
          percentageBasis: "BASIC",
          isProratable: true,
          value: "20",
          sortOrder: 1,
        },
        {
          code: "PF_EMP",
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
          calculationType: "FIXED",
          percentageBasis: null,
          isProratable: false,
          value: "4000.00",
          sortOrder: 3,
        },
      ],
    },
  };
}

describe("Salary slip domain and service", () => {
  it("builds a grouped salary slip only from a finalized payroll record", async () => {
    const repository = new InMemoryPayrollRepository();
    const context = createEmployeeContext();
    repository.contexts.push(context);
    repository.rates.set("INR", [
      { id: "44444444-4444-4444-8444-444444444444", effectiveDate: "2026-04-30", ratePerUsd: "85" },
    ]);
    const generatedAt = new Date("2026-05-06T09:30:00.000Z");
    const service = new PayrollService(repository, () => generatedAt);

    const run = await service.generate({ periodYear: 2026, periodMonth: 4, paydayDay: 5 });
    const draftRecord = await service.getById(run.records[0]!.id);

    expect(() => buildSalarySlip(draftRecord, generatedAt)).toThrowError(PayrollError);
    try {
      buildSalarySlip(draftRecord, generatedAt);
    } catch (error) {
      expect(error).toBeInstanceOf(PayrollError);
      expect((error as PayrollError).code).toBe("PAYROLL_NOT_FINALIZED");
    }

    const finalized = await service.finalizeById(draftRecord.id);
    const slip = buildSalarySlip(finalized, generatedAt);

    expect(slip).toMatchObject({
      payrollRecordId: finalized.id,
      periodYear: 2026,
      periodMonth: 4,
      periodLabel: "2026-04",
      paydayDate: "2026-05-05",
      finalizedAt: "2026-05-06T09:30:00.000Z",
      generatedAt: "2026-05-06T09:30:00.000Z",
      employee: {
        id: context.employee.id,
        employeeCode: "EMP-001",
        fullName: "Asha Rao",
        country: "India",
        department: "Engineering",
        jobTitle: "Senior Engineer",
        employmentType: "FULL_TIME",
      },
      attendance: {
        calendarDaysInMonth: 30,
        eligibleDays: 30,
        unpaidLeaveDays: "0",
        paidDays: "30",
      },
      currencyCode: "INR",
      appliedFxRate: "85",
      totals: {
        grossAmount: "120000.00",
        deductionsAmount: "12000.00",
        netAmount: "108000.00",
        employerContributionsAmount: "4000.00",
        ctcAmount: "124000.00",
      },
    });
    expect(slip.earnings.map((item) => item.componentCode)).toEqual(["BASIC", "HRA"]);
    expect(slip.deductions.map((item) => item.componentCode)).toEqual(["PF_EMP"]);
    expect(slip.employerContributions.map((item) => item.componentCode)).toEqual(["GRATUITY"]);
  });

  it("enforces employee existence, paid month presence, and finalization in PayrollService", async () => {
    const repository = new InMemoryPayrollRepository();
    const context = createEmployeeContext();
    repository.contexts.push(context);
    const service = new PayrollService(repository, () => new Date("2026-05-06T09:30:00.000Z"));

    await expect(
      service.getSalarySlipByEmployeeAndPeriod("99999999-9999-4999-8999-999999999999", 2026, 4),
    ).rejects.toMatchObject({ code: "EMPLOYEE_NOT_FOUND" });

    await expect(
      service.getSalarySlipByEmployeeAndPeriod(context.employee.id, 2026, 4),
    ).rejects.toMatchObject({ code: "SALARY_SLIP_NOT_FOUND" });

    await expect(
      service.getSalarySlipByEmployeeAndPeriod(context.employee.id, 2026, 13),
    ).rejects.toMatchObject({ code: "INVALID_PAYROLL_PERIOD" });

    const run = await service.generate({ periodYear: 2026, periodMonth: 4, paydayDay: 5 });
    const recordId = run.records[0]!.id;

    await expect(
      service.getSalarySlipByEmployeeAndPeriod(context.employee.id, 2026, 4),
    ).rejects.toMatchObject({ code: "PAYROLL_NOT_FINALIZED" });

    await expect(service.getSalarySlipByPayrollId(recordId)).rejects.toMatchObject({
      code: "PAYROLL_NOT_FINALIZED",
    });

    await service.finalizeById(recordId);

    const slipByEmployee = await service.getSalarySlipByEmployeeAndPeriod(context.employee.id, 2026, 4);
    const slipById = await service.getSalarySlipByPayrollId(recordId);

    expect(slipByEmployee.payrollRecordId).toBe(recordId);
    expect(slipById).toEqual(slipByEmployee);
  });

  it("renders a valid PDF salary slip document only when finalized", async () => {
    const repository = new InMemoryPayrollRepository();
    const context = createEmployeeContext();
    repository.contexts.push(context);
    repository.rates.set("INR", [
      { id: "44444444-4444-4444-8444-444444444444", effectiveDate: "2026-04-30", ratePerUsd: "85" },
    ]);
    const renderer = new PdfkitSalarySlipRenderer();
    const service = new PayrollService(
      repository,
      () => new Date("2026-05-06T09:30:00.000Z"),
      renderer,
    );

    const run = await service.generate({ periodYear: 2026, periodMonth: 4, paydayDay: 5 });
    const recordId = run.records[0]!.id;

    await expect(
      service.generateSalarySlipPdfByEmployeeAndPeriod(context.employee.id, 2026, 4),
    ).rejects.toMatchObject({ code: "PAYROLL_NOT_FINALIZED" });

    await service.finalizeById(recordId);

    const pdfByEmployee = await service.generateSalarySlipPdfByEmployeeAndPeriod(context.employee.id, 2026, 4);
    const pdfById = await service.generateSalarySlipPdfByPayrollId(recordId);

    expect(pdfByEmployee.filename).toBe("salary-slip-EMP-001-2026-04.pdf");
    expect(pdfById.filename).toBe("salary-slip-EMP-001-2026-04.pdf");
    expect(Buffer.isBuffer(pdfByEmployee.content)).toBe(true);
    expect(pdfByEmployee.content.subarray(0, 5).toString("ascii")).toBe("%PDF-");
    expect(pdfByEmployee.content.includes("%%EOF")).toBe(true);
    expect(pdfByEmployee.content.byteLength).toBeGreaterThan(500);
    expect(pdfById.content.subarray(0, 5).toString("ascii")).toBe("%PDF-");
  });
});
