import { describe, expect, it } from "vitest";
import { createTestSalaryTemplateService } from "../support/salary-templates.js";

describe("SalaryTemplateService - create", () => {
  it("saves a valid template with resolved defaults and overrides (AC-03.1, AC-03.10, BR-20..23)", async () => {
    const { componentRepository, service } = createTestSalaryTemplateService();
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

    const created = await service.createTemplate({
      name: " India Engineering ",
      description: " Standard package ",
      currencyCode: "inr",
      components: [
        { componentId: basic.id, value: "40000", sortOrder: 1 },
        { componentId: hra.id, sortOrder: 2 },
      ],
    });

    expect(created.name).toBe("India Engineering");
    expect(created.currencyCode).toBe("INR");
    expect(created.isActive).toBe(true);
    expect(created.components).toHaveLength(2);
    expect(created.components[0]).toMatchObject({
      componentCode: "BASIC",
      value: "40000",
      sortOrder: 1,
    });
    expect(created.components[1]).toMatchObject({
      componentCode: "HRA",
      value: "20",
      calculationType: "PERCENTAGE",
      percentageBasis: "BASIC",
      sortOrder: 2,
    });
  });

  it("rejects missing BASIC, duplicates, inactive components, duplicate names, and currency mismatches (AC-02.7, AC-03.2, AC-03.3, BR-20..22)", async () => {
    const { componentRepository, service } = createTestSalaryTemplateService();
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
      name: "HRA",
      description: null,
      category: "EARNING",
      calculationType: "PERCENTAGE",
      percentageBasis: "BASIC",
      defaultValue: "20",
      defaultCurrencyCode: null,
      isProratable: true,
      isActive: true,
    });
    const inactive = await componentRepository.create({
      code: "OLD_BONUS",
      name: "Old Bonus",
      description: null,
      category: "EARNING",
      calculationType: "FIXED",
      percentageBasis: null,
      defaultValue: "100",
      defaultCurrencyCode: "USD",
      isProratable: false,
      isActive: false,
    });

    await expect(
      service.createTemplate({
        name: "No Basic",
        currencyCode: "USD",
        components: [{ componentId: hra.id }],
      }),
    ).rejects.toMatchObject({ code: "BASIC_COMPONENT_REQUIRED" });

    await expect(
      service.createTemplate({
        name: "Zero Basic",
        currencyCode: "USD",
        components: [{ componentId: basic.id, value: "0" }],
      }),
    ).rejects.toMatchObject({ code: "INVALID_BASIC_COMPONENT" });

    await expect(
      service.createTemplate({
        name: "Duplicate Comp",
        currencyCode: "USD",
        components: [
          { componentId: basic.id },
          { componentId: hra.id },
          { componentId: hra.id },
        ],
      }),
    ).rejects.toMatchObject({ code: "DUPLICATE_TEMPLATE_COMPONENT" });

    await expect(
      service.createTemplate({
        name: "Inactive Comp",
        currencyCode: "USD",
        components: [{ componentId: basic.id }, { componentId: inactive.id }],
      }),
    ).rejects.toMatchObject({ code: "INACTIVE_COMPONENT_NOT_ALLOWED" });

    await expect(
      service.createTemplate({
        name: "INR Missing Override",
        currencyCode: "INR",
        components: [{ componentId: basic.id }],
      }),
    ).rejects.toMatchObject({ code: "FIXED_COMPONENT_CURRENCY_MISMATCH" });

    await expect(
      service.createTemplate({
        name: "Unsupported Currency",
        currencyCode: "ZZZ",
        components: [{ componentId: basic.id, value: "1000" }],
      }),
    ).rejects.toMatchObject({ code: "UNSUPPORTED_CURRENCY" });

    await service.createTemplate({
      name: "US Standard",
      currencyCode: "USD",
      components: [{ componentId: basic.id }],
    });

    await expect(
      service.createTemplate({
        name: " us standard ",
        currencyCode: "USD",
        components: [{ componentId: basic.id }],
      }),
    ).rejects.toMatchObject({ code: "TEMPLATE_NAME_ALREADY_EXISTS" });
  });

  it("retrieves, filters, updates components, and previews monthly salary using FR-05 (FR-03, FR-05, BR-23, BR-24)", async () => {
    const { componentRepository, service } = createTestSalaryTemplateService();
    const basic = await componentRepository.create({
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
      percentageBasis: "GROSS",
      defaultValue: "10",
      defaultCurrencyCode: null,
      isProratable: false,
      isActive: true,
    });

    const created = await service.createTemplate({
      name: "US Engineering",
      currencyCode: "USD",
      components: [
        { componentId: basic.id, value: "4000", sortOrder: 1 },
        { componentId: hra.id, value: "20", sortOrder: 2 },
        { componentId: pf.id, value: "10", sortOrder: 3 },
      ],
    });

    const fetched = await service.getTemplateById(created.id);
    expect(fetched.name).toBe("US Engineering");

    await expect(service.getTemplateById("00000000-0000-4000-8000-999999999999")).rejects.toMatchObject({
      code: "TEMPLATE_NOT_FOUND",
    });

    const updated = await service.updateTemplate(created.id, {
      isActive: false,
      components: [
        { componentId: basic.id, value: "5000", sortOrder: 1 },
        { componentId: hra.id, value: "25", sortOrder: 2 },
      ],
    });
    expect(updated.isActive).toBe(false);
    expect(updated.components).toHaveLength(2);
    expect(updated.components[1]).toMatchObject({ componentCode: "HRA", value: "25" });

    const inactive = await service.listTemplates({ isActive: false, currencyCode: "USD" });
    expect(inactive).toHaveLength(1);

    const preview = await service.previewSalary({
      currencyCode: "USD",
      components: [
        { componentId: basic.id, value: "4000" },
        { componentId: hra.id, value: "25" },
        { componentId: pf.id, value: "10" },
      ],
    });
    expect(preview.totals).toStrictEqual({
      gross: "5000.00",
      deductions: "500.00",
      net: "4500.00",
      employerContributions: "0.00",
      ctc: "5000.00",
    });

    const jpyPreview = await service.previewSalary({
      currencyCode: "JPY",
      components: [
        { componentId: basic.id, value: "301" },
        { componentId: hra.id, value: "1.5" },
      ],
    });
    expect(jpyPreview.totals.gross).toBe("306");
  });
});
