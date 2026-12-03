import { describe, expect, it } from "vitest";
import { createTestSalaryStructureService } from "../support/salary-structures.js";

describe("SalaryStructureService - initial assignment", () => {
  it("assigns a template with overrides and optional removals as an immutable snapshot on joiningDate (AC-03.4..03.6, AC-03.10, AC-04.1, BR-32)", async () => {
    const {
      employeeRepository,
      componentRepository,
      templateRepository,
      service,
    } = createTestSalaryStructureService();

    const employee = await employeeRepository.create({
      employeeCode: "EMP-100",
      email: "anita@acme.test",
      fullName: "Anita Sharma",
      country: "India",
      department: "Engineering",
      jobTitle: "Engineer",
      employmentType: "FULL_TIME",
      joiningDate: "2026-04-16",
    });

    const basic = await componentRepository.create({
      code: "BASIC",
      name: "Basic Salary",
      description: null,
      category: "EARNING",
      calculationType: "FIXED",
      percentageBasis: null,
      defaultValue: "3000",
      defaultCurrencyCode: "USD",
      isProratable: true,
      isActive: true,
    });
    const hra = await componentRepository.create({
      code: "HRA",
      name: "House Rent Allowance",
      description: null,
      category: "EARNING",
      calculationType: "PERCENTAGE",
      percentageBasis: "BASIC",
      defaultValue: "20",
      defaultCurrencyCode: null,
      isProratable: true,
      isActive: true,
    });
    const pf = await componentRepository.create({
      code: "PF",
      name: "Provident Fund",
      description: null,
      category: "DEDUCTION",
      calculationType: "PERCENTAGE",
      percentageBasis: "BASIC",
      defaultValue: "12",
      defaultCurrencyCode: null,
      isProratable: true,
      isActive: true,
    });

    const template = await templateRepository.create({
      name: "USD Engineering",
      description: null,
      currencyCode: "USD",
      isActive: true,
      components: [
        { componentId: basic.id, value: "4000", sortOrder: 1 },
        { componentId: hra.id, value: "20", sortOrder: 2 },
        { componentId: pf.id, value: "12", sortOrder: 3 },
      ],
    });

    const assigned = await service.assignStructure(employee.id, {
      sourceTemplateId: template.id,
      currencyCode: "USD",
      effectiveFrom: "2026-04-16",
      components: [
        { componentId: basic.id, value: "4000", sortOrder: 1 },
        { componentId: hra.id, value: "25", sortOrder: 2 },
      ],
    });

    expect(assigned.effectiveFrom).toBe("2026-04-16");
    expect(assigned.effectiveTo).toBeNull();
    expect(assigned.status).toBe("ACTIVE");
    expect(assigned.sourceTemplateId).toBe(template.id);
    expect(assigned.components).toHaveLength(2);
    expect(assigned.components[1]).toMatchObject({
      componentCode: "HRA",
      calculationType: "PERCENTAGE",
      percentageBasis: "BASIC",
      isProratable: true,
      value: "25",
      baseAmount: "4000.00",
      calculatedAmount: "1000.00",
    });
    expect(assigned.totals).toStrictEqual({
      gross: "5000.00",
      deductions: "0.00",
      net: "5000.00",
      employerContributions: "0.00",
      ctc: "5000.00",
    });
  });

  it("rejects inactive employees, inactive templates, currency mismatch, inactive components, and non-joining initial date (AC-02.7, AC-03.8, AC-03.9, AC-04.6, BR-32)", async () => {
    const {
      employeeRepository,
      componentRepository,
      templateRepository,
      service,
    } = createTestSalaryStructureService();

    const activeEmp = await employeeRepository.create({
      employeeCode: "EMP-200",
      email: "active@acme.test",
      fullName: "Active Person",
      country: "India",
      department: "Engineering",
      jobTitle: "Engineer",
      employmentType: "FULL_TIME",
      joiningDate: "2026-04-16",
    });
    const inactiveEmp = await employeeRepository.create({
      employeeCode: "EMP-201",
      email: "inactive@acme.test",
      fullName: "Inactive Person",
      country: "India",
      department: "Engineering",
      jobTitle: "Engineer",
      employmentType: "FULL_TIME",
      joiningDate: "2026-01-01",
    });
    await employeeRepository.deactivate(inactiveEmp.id, "2026-03-31");

    const basic = await componentRepository.create({
      code: "BASIC",
      name: "Basic Salary",
      description: null,
      category: "EARNING",
      calculationType: "FIXED",
      percentageBasis: null,
      defaultValue: "3000",
      defaultCurrencyCode: "USD",
      isProratable: true,
      isActive: true,
    });
    const oldComp = await componentRepository.create({
      code: "OLD",
      name: "Old Allowance",
      description: null,
      category: "EARNING",
      calculationType: "FIXED",
      percentageBasis: null,
      defaultValue: "100",
      defaultCurrencyCode: "USD",
      isProratable: false,
      isActive: false,
    });

    const usdTemplate = await templateRepository.create({
      name: "USD Active",
      description: null,
      currencyCode: "USD",
      isActive: true,
      components: [{ componentId: basic.id, value: "3000", sortOrder: 1 }],
    });
    const inactiveTemplate = await templateRepository.create({
      name: "USD Inactive",
      description: null,
      currencyCode: "USD",
      isActive: false,
      components: [{ componentId: basic.id, value: "3000", sortOrder: 1 }],
    });

    await expect(
      service.assignStructure(inactiveEmp.id, {
        currencyCode: "USD",
        effectiveFrom: "2026-01-01",
        components: [{ componentId: basic.id, value: "3000" }],
      }),
    ).rejects.toMatchObject({ code: "EMPLOYEE_INACTIVE" });

    await expect(
      service.assignStructure(activeEmp.id, {
        sourceTemplateId: inactiveTemplate.id,
        currencyCode: "USD",
        effectiveFrom: "2026-04-16",
      }),
    ).rejects.toMatchObject({ code: "INACTIVE_TEMPLATE_NOT_ALLOWED" });

    await expect(
      service.assignStructure(activeEmp.id, {
        sourceTemplateId: usdTemplate.id,
        currencyCode: "INR",
        effectiveFrom: "2026-04-16",
        components: [{ componentId: basic.id, value: "50000" }],
      }),
    ).rejects.toMatchObject({ code: "TEMPLATE_CURRENCY_MISMATCH" });

    await expect(
      service.assignStructure(activeEmp.id, {
        currencyCode: "USD",
        effectiveFrom: "2026-04-16",
        components: [
          { componentId: basic.id, value: "3000" },
          { componentId: oldComp.id, value: "100" },
        ],
      }),
    ).rejects.toMatchObject({ code: "INACTIVE_COMPONENT_NOT_ALLOWED" });

    await expect(
      service.assignStructure(activeEmp.id, {
        currencyCode: "USD",
        effectiveFrom: "2026-05-01",
        components: [{ componentId: basic.id, value: "3000" }],
      }),
    ).rejects.toMatchObject({ code: "INVALID_EFFECTIVE_DATE" });
  });

  it("enforces first-of-month revisions, backdating rules, historical lookup, and master edit isolation (AC-03.7, AC-04.2..04.7, AC-06.14)", async () => {
    const {
      employeeRepository,
      componentRepository,
      templateRepository,
      repository,
      service,
    } = createTestSalaryStructureService();

    const employee = await employeeRepository.create({
      employeeCode: "EMP-300",
      email: "rev@acme.test",
      fullName: "Revision User",
      country: "USA",
      department: "Engineering",
      jobTitle: "Engineer",
      employmentType: "FULL_TIME",
      joiningDate: "2026-01-01",
    });
    const basic = await componentRepository.create({
      code: "BASIC",
      name: "Basic Salary",
      description: null,
      category: "EARNING",
      calculationType: "FIXED",
      percentageBasis: null,
      defaultValue: "3000",
      defaultCurrencyCode: "USD",
      isProratable: true,
      isActive: true,
    });
    const template = await templateRepository.create({
      name: "US Base",
      description: null,
      currencyCode: "USD",
      isActive: true,
      components: [{ componentId: basic.id, value: "3000", sortOrder: 1 }],
    });

    await service.assignStructure(employee.id, {
      sourceTemplateId: template.id,
      currencyCode: "USD",
      effectiveFrom: "2026-01-01",
    });

    await templateRepository.update(template.id, {
      name: "US Base",
      description: null,
      currencyCode: "USD",
      isActive: true,
      components: [{ componentId: basic.id, value: "9999", sortOrder: 1 }],
    });
    await componentRepository.update(basic.id, {
      code: "BASIC",
      name: "Updated Master Basic",
      description: null,
      category: "EARNING",
      calculationType: "FIXED",
      percentageBasis: null,
      defaultValue: "9999",
      defaultCurrencyCode: "USD",
      isProratable: true,
      isActive: true,
    });

    const afterMasterEdit = await service.getApplicableStructure(employee.id, "2026-01-15");
    expect(afterMasterEdit?.totals.gross).toBe("3000.00");
    expect(afterMasterEdit?.components[0].componentName).toBe("Basic Salary");

    await expect(
      service.assignStructure(employee.id, {
        currencyCode: "USD",
        effectiveFrom: "2026-04-11",
        components: [{ componentId: basic.id, value: "6000" }],
      }),
    ).rejects.toMatchObject({ code: "INVALID_EFFECTIVE_DATE" });

    await service.assignStructure(employee.id, {
      currencyCode: "USD",
      effectiveFrom: "2026-05-01",
      components: [{ componentId: basic.id, value: "6000" }],
    });

    await expect(
      service.assignStructure(employee.id, {
        currencyCode: "USD",
        effectiveFrom: "2026-05-01",
        components: [{ componentId: basic.id, value: "6500" }],
      }),
    ).rejects.toMatchObject({ code: "OVERLAPPING_REVISION" });

    repository.addFinalizedPayrollPeriod(employee.id, 2026, 1);

    const backdated = await service.assignStructure(employee.id, {
      currencyCode: "USD",
      effectiveFrom: "2026-02-01",
      components: [{ componentId: basic.id, value: "4500" }],
    });
    expect(backdated.effectiveFrom).toBe("2026-02-01");
    expect(backdated.effectiveTo).toBe("2026-04-30");

    repository.addFinalizedPayrollPeriod(employee.id, 2026, 3);
    await expect(
      service.assignStructure(employee.id, {
        currencyCode: "USD",
        effectiveFrom: "2026-03-01",
        components: [{ componentId: basic.id, value: "4800" }],
      }),
    ).rejects.toMatchObject({ code: "FINALIZED_PERIOD_CONFLICT" });

    const jan = await service.getApplicableStructure(employee.id, "2026-01-31");
    const mar = await service.getApplicableStructure(employee.id, "2026-03-15");
    const may = await service.getApplicableStructure(employee.id, "2026-05-01");
    const preJoin = await service.getApplicableStructure(employee.id, "2025-12-31");

    expect(jan?.totals.gross).toBe("3000.00");
    expect(mar?.totals.gross).toBe("4500.00");
    expect(may?.totals.gross).toBe("6000.00");
    expect(preJoin).toBeNull();
  });

  it("edits an unfinalized salary structure via invalidate-and-replace and rejects edits covering finalized payroll (FR-04, BR-31, PD-02, PD-05)", async () => {
    const {
      employeeRepository,
      componentRepository,
      templateRepository,
      repository,
      service,
    } = createTestSalaryStructureService();

    const employee = await employeeRepository.create({
      employeeCode: "EMP-400",
      email: "edit@acme.test",
      fullName: "Editable Salary",
      country: "USA",
      department: "Engineering",
      jobTitle: "Engineer",
      employmentType: "FULL_TIME",
      joiningDate: "2026-01-02",
    });

    const basic = await componentRepository.create({
      code: "BASIC",
      name: "Basic Salary",
      description: null,
      category: "EARNING",
      calculationType: "FIXED",
      percentageBasis: null,
      defaultValue: "3000",
      defaultCurrencyCode: "USD",
      isProratable: true,
      isActive: true,
    });
    const hra = await componentRepository.create({
      code: "HRA",
      name: "House Rent Allowance",
      description: null,
      category: "EARNING",
      calculationType: "PERCENTAGE",
      percentageBasis: "BASIC",
      defaultValue: "20",
      defaultCurrencyCode: null,
      isProratable: true,
      isActive: true,
    });

    const template = await templateRepository.create({
      name: "US Standard",
      description: null,
      currencyCode: "USD",
      isActive: true,
      components: [
        { componentId: basic.id, value: "3000", sortOrder: 1 },
        { componentId: hra.id, value: "20", sortOrder: 2 },
      ],
    });

    const initial = await service.assignStructure(employee.id, {
      sourceTemplateId: template.id,
      currencyCode: "USD",
      effectiveFrom: "2026-01-02",
      components: [
        { componentId: basic.id, value: "3000", sortOrder: 1 },
        { componentId: hra.id, value: "20", sortOrder: 2 },
      ],
    });

    const mayRevision = await service.assignStructure(employee.id, {
      currencyCode: "USD",
      effectiveFrom: "2026-05-01",
      components: [{ componentId: basic.id, value: "5000", sortOrder: 1 }],
    });

    const editedInitial = await service.updateStructure(initial.id, {
      sourceTemplateId: template.id,
      currencyCode: "USD",
      components: [
        { componentId: basic.id, value: "3500", sortOrder: 1 },
        { componentId: hra.id, value: "20", sortOrder: 2 },
      ],
    });

    expect(editedInitial.id).not.toBe(initial.id);
    expect(editedInitial.status).toBe("ACTIVE");
    expect(editedInitial.effectiveFrom).toBe("2026-01-02");
    expect(editedInitial.effectiveTo).toBe("2026-04-30");
    expect(editedInitial.totals.gross).toBe("4200.00");

    const oldInitial = await service.getStructureById(initial.id);
    expect(oldInitial.status).toBe("INVALIDATED");

    await expect(
      service.updateStructure(initial.id, {
        currencyCode: "USD",
        components: [{ componentId: basic.id, value: "3600", sortOrder: 1 }],
      }),
    ).rejects.toMatchObject({ code: "STRUCTURE_ALREADY_INVALIDATED" });

    const janLookup = await service.getApplicableStructure(employee.id, "2026-01-15");
    expect(janLookup?.id).toBe(editedInitial.id);
    expect(janLookup?.totals.gross).toBe("4200.00");

    const editedMay = await service.updateStructure(mayRevision.id, {
      currencyCode: "USD",
      components: [{ componentId: basic.id, value: "5500", sortOrder: 1 }],
    });
    expect(editedMay.effectiveFrom).toBe("2026-05-01");
    expect(editedMay.effectiveTo).toBeNull();
    expect(editedMay.totals.gross).toBe("5500.00");

    repository.addFinalizedPayrollPeriod(employee.id, 2026, 2);
    await expect(
      service.updateStructure(editedInitial.id, {
        currencyCode: "USD",
        components: [{ componentId: basic.id, value: "3900", sortOrder: 1 }],
      }),
    ).rejects.toMatchObject({ code: "FINALIZED_PERIOD_CONFLICT" });
  });
});
