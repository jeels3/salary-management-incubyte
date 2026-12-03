import { calculateMonthlySalary } from "../../salary-calculation/domain/salary-calculator.js";
import type { SalaryCalculationResult } from "../../salary-calculation/domain/salary-calculation.types.js";
import { SalaryTemplateError } from "../domain/salary-template.errors.js";
import type { SalaryTemplateRepository } from "../domain/salary-template.repository.js";
import type {
  CreateSalaryTemplateInput,
  PreviewSalaryTemplateInput,
  SalaryTemplate,
  SalaryTemplateListQuery,
  UpdateSalaryTemplateInput,
} from "../domain/salary-template.types.js";
import {
  normalizeTemplateCurrency,
  resolveAndValidateTemplateComponents,
  validateCreateTemplateInput,
  validateUpdateTemplateInput,
} from "../domain/salary-template.validation.js";

export class SalaryTemplateService {
  constructor(private readonly repository: SalaryTemplateRepository) {}

  private async ensureActiveCurrency(currencyCode: string) {
    const normalized = normalizeTemplateCurrency(currencyCode);
    const currency = await this.repository.findActiveCurrency(normalized);
    if (!currency) {
      throw new SalaryTemplateError("UNSUPPORTED_CURRENCY", `Unsupported or inactive currency: ${normalized}`);
    }
    return currency;
  }

  async createTemplate(input: CreateSalaryTemplateInput): Promise<SalaryTemplate> {
    await this.ensureActiveCurrency(input.currencyCode);
    const componentIds = Array.from(new Set(input.components.map((item) => item.componentId)));
    const catalogComponents = await this.repository.findComponentsByIds(componentIds);
    const normalized = validateCreateTemplateInput(input, catalogComponents);
    return this.repository.create(normalized);
  }

  async getTemplateById(id: string): Promise<SalaryTemplate> {
    const template = await this.repository.findById(id);
    if (!template) {
      throw new SalaryTemplateError("TEMPLATE_NOT_FOUND", "Salary template not found");
    }
    return template;
  }

  async updateTemplate(id: string, input: UpdateSalaryTemplateInput): Promise<SalaryTemplate> {
    const existing = await this.repository.findById(id);
    if (!existing) {
      throw new SalaryTemplateError("TEMPLATE_NOT_FOUND", "Salary template not found");
    }
    const targetCurrencyCode = input.currencyCode ?? existing.currencyCode;
    await this.ensureActiveCurrency(targetCurrencyCode);

    const componentIds = Array.from(
      new Set((input.components ?? existing.components).map((item) => item.componentId)),
    );
    const catalogComponents = await this.repository.findComponentsByIds(componentIds);
    const normalized = validateUpdateTemplateInput(existing, input, catalogComponents);
    const updated = await this.repository.update(id, normalized);
    if (!updated) {
      throw new SalaryTemplateError("TEMPLATE_NOT_FOUND", "Salary template not found");
    }
    return updated;
  }

  async previewSalary(input: PreviewSalaryTemplateInput): Promise<SalaryCalculationResult> {
    const currency = await this.ensureActiveCurrency(input.currencyCode);
    const componentIds = Array.from(new Set(input.components.map((item) => item.componentId)));
    const catalogComponents = await this.repository.findComponentsByIds(componentIds);
    const { normalizedComponents, resolvedCatalog } = resolveAndValidateTemplateComponents(
      input.components,
      catalogComponents,
      currency.code,
    );
    const catalogById = new Map(resolvedCatalog.map((c) => [c.id, c]));

    return calculateMonthlySalary({
      currencyCode: currency.code,
      currencyPrecision: currency.decimalPrecision,
      components: normalizedComponents.map((item) => {
        const comp = catalogById.get(item.componentId)!;
        return {
          code: comp.code,
          name: comp.name,
          category: comp.category,
          calculationType: comp.calculationType,
          percentageBasis: comp.percentageBasis,
          value: item.value,
        };
      }),
    });
  }

  async listTemplates(query: SalaryTemplateListQuery = {}): Promise<SalaryTemplate[]> {
    return this.repository.list(query);
  }
}
