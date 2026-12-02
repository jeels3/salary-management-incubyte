import { SalaryComponentError } from "../domain/salary-component.errors.js";
import type { SalaryComponentRepository } from "../domain/salary-component.repository.js";
import type {
  CreateSalaryComponentInput,
  Currency,
  SalaryComponent,
  SalaryComponentListQuery,
  UpdateSalaryComponentInput,
} from "../domain/salary-component.types.js";
import {
  mergeAndValidateComponentUpdate,
  validateComponentState,
} from "../domain/salary-component.validation.js";

export class SalaryComponentService {
  constructor(private readonly repository: SalaryComponentRepository) {}

  async listCurrencies(includeInactive = false): Promise<Currency[]> {
    return this.repository.listCurrencies(includeInactive);
  }

  private async ensureCurrencySupported(currencyCode: string | null): Promise<void> {
    if (currencyCode === null) {
      return;
    }
    const currency = await this.repository.findActiveCurrency(currencyCode);
    if (!currency) {
      throw new SalaryComponentError(
        "UNSUPPORTED_CURRENCY",
        `Unsupported or inactive currency: ${currencyCode}`,
      );
    }
  }

  async createComponent(input: CreateSalaryComponentInput): Promise<SalaryComponent> {
    const normalized = validateComponentState(input);
    await this.ensureCurrencySupported(normalized.defaultCurrencyCode);
    return this.repository.create(normalized);
  }

  async getComponentById(id: string): Promise<SalaryComponent> {
    const component = await this.repository.findById(id);
    if (!component) {
      throw new SalaryComponentError("COMPONENT_NOT_FOUND", "Salary component not found");
    }
    return component;
  }

  async updateComponent(id: string, input: UpdateSalaryComponentInput): Promise<SalaryComponent> {
    const existing = await this.repository.findById(id);
    if (!existing) {
      throw new SalaryComponentError("COMPONENT_NOT_FOUND", "Salary component not found");
    }
    const normalized = mergeAndValidateComponentUpdate(existing, input);
    await this.ensureCurrencySupported(normalized.defaultCurrencyCode);
    const updated = await this.repository.update(id, normalized);
    if (!updated) {
      throw new SalaryComponentError("COMPONENT_NOT_FOUND", "Salary component not found");
    }
    return updated;
  }

  async listComponents(query: SalaryComponentListQuery = {}): Promise<SalaryComponent[]> {
    return this.repository.list(query);
  }
}
