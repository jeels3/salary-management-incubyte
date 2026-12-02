import { SalaryComponentService } from "../../src/salary-components/application/salary-component.service.js";
import { SalaryComponentError } from "../../src/salary-components/domain/salary-component.errors.js";
import type { SalaryComponentRepository } from "../../src/salary-components/domain/salary-component.repository.js";
import type {
  Currency,
  NormalizedSalaryComponentData,
  SalaryComponent,
  SalaryComponentListQuery,
} from "../../src/salary-components/domain/salary-component.types.js";

export class InMemorySalaryComponentRepository implements SalaryComponentRepository {
  private readonly currencies: Currency[] = [
    { code: "USD", name: "US Dollar", decimalPrecision: 2, isActive: true },
    { code: "INR", name: "Indian Rupee", decimalPrecision: 2, isActive: true },
    { code: "JPY", name: "Japanese Yen", decimalPrecision: 0, isActive: true },
    { code: "ZZZ", name: "Inactive Currency", decimalPrecision: 2, isActive: false },
  ];

  private readonly components: SalaryComponent[] = [];
  private sequence = 0;

  async listCurrencies(includeInactive = false): Promise<Currency[]> {
    return this.currencies
      .filter((currency) => includeInactive || currency.isActive)
      .sort((a, b) => a.code.localeCompare(b.code))
      .map((currency) => ({ ...currency }));
  }

  async findActiveCurrency(code: string): Promise<Currency | null> {
    const found = this.currencies.find((currency) => currency.code === code && currency.isActive);
    return found ? { ...found } : null;
  }

  async create(data: NormalizedSalaryComponentData): Promise<SalaryComponent> {
    if (this.components.some((c) => c.code.toUpperCase() === data.code.toUpperCase())) {
      throw new SalaryComponentError("COMPONENT_CODE_ALREADY_EXISTS", "Component code already exists");
    }
    this.sequence += 1;
    const now = new Date(Date.UTC(2026, 0, 1, 0, 0, this.sequence)).toISOString();
    const created: SalaryComponent = {
      id: `20000000-0000-4000-8000-${String(this.sequence).padStart(12, "0")}`,
      ...data,
      createdAt: now,
      updatedAt: now,
    };
    this.components.push(created);
    return { ...created };
  }

  async findById(id: string): Promise<SalaryComponent | null> {
    const found = this.components.find((c) => c.id === id);
    return found ? { ...found } : null;
  }

  async update(id: string, data: NormalizedSalaryComponentData): Promise<SalaryComponent | null> {
    const existing = this.components.find((c) => c.id === id);
    if (!existing) {
      return null;
    }
    if (this.components.some((c) => c.id !== id && c.code.toUpperCase() === data.code.toUpperCase())) {
      throw new SalaryComponentError("COMPONENT_CODE_ALREADY_EXISTS", "Component code already exists");
    }
    Object.assign(existing, data, { updatedAt: new Date(Date.UTC(2026, 0, 2)).toISOString() });
    return { ...existing };
  }

  async list(query: SalaryComponentListQuery): Promise<SalaryComponent[]> {
    let filtered = this.components.slice();
    if (query.category !== undefined) {
      filtered = filtered.filter((c) => c.category === query.category);
    }
    if (query.calculationType !== undefined) {
      filtered = filtered.filter((c) => c.calculationType === query.calculationType);
    }
    if (query.isActive !== undefined) {
      filtered = filtered.filter((c) => c.isActive === query.isActive);
    }
    if (query.search !== undefined) {
      const term = query.search.toLowerCase();
      filtered = filtered.filter(
        (c) => c.code.toLowerCase().includes(term) || c.name.toLowerCase().includes(term),
      );
    }
    return filtered.sort((a, b) => a.code.localeCompare(b.code)).map((item) => ({ ...item }));
  }
}

export function createTestSalaryComponentService() {
  const repository = new InMemorySalaryComponentRepository();
  return { repository, service: new SalaryComponentService(repository) };
}
