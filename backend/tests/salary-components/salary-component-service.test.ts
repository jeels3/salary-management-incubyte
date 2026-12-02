import { describe, expect, it } from "vitest";
import { createTestSalaryComponentService } from "../support/salary-components.js";

describe("SalaryComponentService - create", () => {
  it("saves valid fixed earnings, percentage deductions, and >100% employer contributions (AC-02.1, AC-02.2, AC-02.8, PD-11)", async () => {
    const { service } = createTestSalaryComponentService();

    const basic = await service.createComponent({
      code: " basic ",
      name: " Basic Salary ",
      description: "Core base pay",
      category: "EARNING",
      calculationType: "FIXED",
      percentageBasis: null,
      defaultValue: "40000",
      defaultCurrencyCode: "usd",
      isProratable: true,
      isActive: true,
    });
    expect(basic.code).toBe("BASIC");
    expect(basic.defaultCurrencyCode).toBe("USD");
    expect(basic.defaultValue).toBe("40000");

    const pf = await service.createComponent({
      code: "pf",
      name: "Provident Fund",
      description: null,
      category: "DEDUCTION",
      calculationType: "PERCENTAGE",
      percentageBasis: "GROSS",
      defaultValue: "12",
      defaultCurrencyCode: null,
      isProratable: false,
      isActive: true,
    });
    expect(pf.code).toBe("PF");
    expect(pf.percentageBasis).toBe("GROSS");
    expect(pf.defaultCurrencyCode).toBeNull();

    const match = await service.createComponent({
      code: "EMP_MATCH",
      name: "Employer Match",
      description: null,
      category: "EMPLOYER_CONTRIBUTION",
      calculationType: "PERCENTAGE",
      percentageBasis: "BASIC",
      defaultValue: "150",
      defaultCurrencyCode: null,
      isProratable: true,
      isActive: true,
    });
    expect(match.defaultValue).toBe("150");
  });

  it("rejects duplicate codes case-insensitively, negative values, invalid basis, Gross earnings, unsupported currency, and invalid BASIC (AC-02.3..AC-02.6, BR-15, BR-16, BR-55)", async () => {
    const { service } = createTestSalaryComponentService();

    await service.createComponent({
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

    await expect(
      service.createComponent({
        code: " hra ",
        name: "Duplicate HRA",
        description: null,
        category: "EARNING",
        calculationType: "PERCENTAGE",
        percentageBasis: "BASIC",
        defaultValue: "25",
        defaultCurrencyCode: null,
        isProratable: true,
        isActive: true,
      }),
    ).rejects.toMatchObject({ code: "COMPONENT_CODE_ALREADY_EXISTS" });

    await expect(
      service.createComponent({
        code: "NEG",
        name: "Negative",
        description: null,
        category: "EARNING",
        calculationType: "FIXED",
        percentageBasis: null,
        defaultValue: "-10",
        defaultCurrencyCode: "USD",
        isProratable: true,
        isActive: true,
      }),
    ).rejects.toMatchObject({ code: "INVALID_COMPONENT_DATA" });

    await expect(
      service.createComponent({
        code: "NO_BASIS",
        name: "No Basis",
        description: null,
        category: "DEDUCTION",
        calculationType: "PERCENTAGE",
        percentageBasis: null,
        defaultValue: "10",
        defaultCurrencyCode: null,
        isProratable: true,
        isActive: true,
      }),
    ).rejects.toMatchObject({ code: "INVALID_PERCENTAGE_BASIS" });

    await expect(
      service.createComponent({
        code: "GROSS_EARN",
        name: "Gross Earning",
        description: null,
        category: "EARNING",
        calculationType: "PERCENTAGE",
        percentageBasis: "GROSS",
        defaultValue: "10",
        defaultCurrencyCode: null,
        isProratable: true,
        isActive: true,
      }),
    ).rejects.toMatchObject({ code: "INVALID_PERCENTAGE_BASIS" });

    await expect(
      service.createComponent({
        code: "BAD_CURR",
        name: "Bad Currency",
        description: null,
        category: "EARNING",
        calculationType: "FIXED",
        percentageBasis: null,
        defaultValue: "100",
        defaultCurrencyCode: "ZZZ",
        isProratable: true,
        isActive: true,
      }),
    ).rejects.toMatchObject({ code: "UNSUPPORTED_CURRENCY" });

    await expect(
      service.createComponent({
        code: "BASIC",
        name: "Basic Zero",
        description: null,
        category: "EARNING",
        calculationType: "FIXED",
        percentageBasis: null,
        defaultValue: "0",
        defaultCurrencyCode: "USD",
        isProratable: true,
        isActive: true,
      }),
    ).rejects.toMatchObject({ code: "INVALID_BASIC_COMPONENT" });

    await expect(
      service.createComponent({
        code: "BASIC",
        name: "Basic Pct",
        description: null,
        category: "EARNING",
        calculationType: "PERCENTAGE",
        percentageBasis: "BASIC",
        defaultValue: "50",
        defaultCurrencyCode: null,
        isProratable: true,
        isActive: true,
      }),
    ).rejects.toMatchObject({ code: "INVALID_BASIC_COMPONENT" });
  });

  it("retrieves, filters, and updates components while protecting BASIC and enforcing invariants (FR-02, BR-15, BR-18)", async () => {
    const { service } = createTestSalaryComponentService();

    const basic = await service.createComponent({
      code: "BASIC",
      name: "Basic Salary",
      description: null,
      category: "EARNING",
      calculationType: "FIXED",
      percentageBasis: null,
      defaultValue: "4000",
      defaultCurrencyCode: "USD",
      isProratable: true,
      isActive: true,
    });
    const bonus = await service.createComponent({
      code: "BONUS",
      name: "Annual Bonus",
      description: "Discretionary",
      category: "EARNING",
      calculationType: "FIXED",
      percentageBasis: null,
      defaultValue: "500",
      defaultCurrencyCode: "USD",
      isProratable: false,
      isActive: true,
    });

    const fetched = await service.getComponentById(bonus.id);
    expect(fetched.code).toBe("BONUS");

    await expect(service.getComponentById("00000000-0000-4000-8000-999999999999")).rejects.toMatchObject({
      code: "COMPONENT_NOT_FOUND",
    });

    const deactivated = await service.updateComponent(bonus.id, {
      isActive: false,
      calculationType: "PERCENTAGE",
      percentageBasis: "BASIC",
      defaultValue: "15",
      defaultCurrencyCode: null,
    });
    expect(deactivated.isActive).toBe(false);
    expect(deactivated.calculationType).toBe("PERCENTAGE");
    expect(deactivated.percentageBasis).toBe("BASIC");
    expect(deactivated.defaultCurrencyCode).toBeNull();

    const activeOnly = await service.listComponents({ isActive: true });
    expect(activeOnly.map((c) => c.code)).toStrictEqual(["BASIC"]);

    const bySearch = await service.listComponents({ search: "bonus" });
    expect(bySearch.map((c) => c.code)).toStrictEqual(["BONUS"]);

    await expect(service.updateComponent(basic.id, { isActive: false })).rejects.toMatchObject({
      code: "INVALID_BASIC_COMPONENT",
    });
    await expect(service.updateComponent(basic.id, { code: "BASE" })).rejects.toMatchObject({
      code: "INVALID_BASIC_COMPONENT",
    });

    const transport = await service.createComponent({
      code: "TRANSPORT",
      name: "Transport",
      description: null,
      category: "EARNING",
      calculationType: "FIXED",
      percentageBasis: null,
      defaultValue: "200",
      defaultCurrencyCode: "USD",
      isProratable: false,
      isActive: true,
    });
    await expect(service.updateComponent(transport.id, { code: "basic" })).rejects.toMatchObject({
      code: "COMPONENT_CODE_ALREADY_EXISTS",
    });
  });
});
