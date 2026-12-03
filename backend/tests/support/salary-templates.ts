import type { Currency, SalaryComponent } from "../../src/salary-components/domain/salary-component.types.js";
import { SalaryTemplateService } from "../../src/salary-templates/application/salary-template.service.js";
import { SalaryTemplateError } from "../../src/salary-templates/domain/salary-template.errors.js";
import type { SalaryTemplateRepository } from "../../src/salary-templates/domain/salary-template.repository.js";
import type {
  NormalizedSalaryTemplateData,
  SalaryTemplate,
  SalaryTemplateListQuery,
} from "../../src/salary-templates/domain/salary-template.types.js";
import { InMemorySalaryComponentRepository } from "./salary-components.js";

export class InMemorySalaryTemplateRepository implements SalaryTemplateRepository {
  private readonly templates: SalaryTemplate[] = [];
  private sequence = 0;

  constructor(private readonly componentRepository = new InMemorySalaryComponentRepository()) {}

  async findActiveCurrency(code: string): Promise<Currency | null> {
    return this.componentRepository.findActiveCurrency(code);
  }

  async findComponentsByIds(ids: string[]): Promise<SalaryComponent[]> {
    const all = await this.componentRepository.list({});
    const wanted = new Set(ids);
    return all.filter((c) => wanted.has(c.id));
  }

  async create(data: NormalizedSalaryTemplateData): Promise<SalaryTemplate> {
    if (this.templates.some((t) => t.name.toLowerCase() === data.name.toLowerCase())) {
      throw new SalaryTemplateError("TEMPLATE_NAME_ALREADY_EXISTS", "Template name already exists");
    }
    const catalog = await this.findComponentsByIds(data.components.map((c) => c.componentId));
    const byId = new Map(catalog.map((c) => [c.id, c]));
    this.sequence += 1;
    const now = new Date(Date.UTC(2026, 0, 1, 0, 0, this.sequence)).toISOString();
    const created: SalaryTemplate = {
      id: `30000000-0000-4000-8000-${String(this.sequence).padStart(12, "0")}`,
      name: data.name,
      description: data.description,
      currencyCode: data.currencyCode,
      isActive: data.isActive,
      components: data.components
        .slice()
        .sort((a, b) => a.sortOrder - b.sortOrder)
        .map((item, idx) => {
          const comp = byId.get(item.componentId)!;
          return {
            id: `40000000-0000-4000-8000-${String(this.sequence * 100 + idx + 1).padStart(12, "0")}`,
            componentId: comp.id,
            componentCode: comp.code,
            componentName: comp.name,
            category: comp.category,
            calculationType: comp.calculationType,
            percentageBasis: comp.percentageBasis,
            isProratable: comp.isProratable,
            isActive: comp.isActive,
            value: item.value,
            sortOrder: item.sortOrder,
          };
        }),
      createdAt: now,
      updatedAt: now,
    };
    this.templates.push(created);
    return structuredClone(created);
  }

  async findById(id: string): Promise<SalaryTemplate | null> {
    const found = this.templates.find((t) => t.id === id);
    return found ? structuredClone(found) : null;
  }

  async update(id: string, data: NormalizedSalaryTemplateData): Promise<SalaryTemplate | null> {
    const existing = this.templates.find((t) => t.id === id);
    if (!existing) {
      return null;
    }
    if (this.templates.some((t) => t.id !== id && t.name.toLowerCase() === data.name.toLowerCase())) {
      throw new SalaryTemplateError("TEMPLATE_NAME_ALREADY_EXISTS", "Template name already exists");
    }
    const catalog = await this.findComponentsByIds(data.components.map((c) => c.componentId));
    const byId = new Map(catalog.map((c) => [c.id, c]));
    existing.name = data.name;
    existing.description = data.description;
    existing.currencyCode = data.currencyCode;
    existing.isActive = data.isActive;
    existing.updatedAt = new Date(Date.UTC(2026, 0, 2)).toISOString();
    existing.components = data.components
      .slice()
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((item, idx) => {
        const comp = byId.get(item.componentId)!;
        return {
          id: `40000000-0000-4000-8000-${String(idx + 1).padStart(12, "0")}`,
          componentId: comp.id,
          componentCode: comp.code,
          componentName: comp.name,
          category: comp.category,
          calculationType: comp.calculationType,
          percentageBasis: comp.percentageBasis,
          isProratable: comp.isProratable,
          isActive: comp.isActive,
          value: item.value,
          sortOrder: item.sortOrder,
        };
      });
    return structuredClone(existing);
  }

  async list(query: SalaryTemplateListQuery): Promise<SalaryTemplate[]> {
    let filtered = this.templates.slice();
    if (query.currencyCode !== undefined) {
      const code = query.currencyCode.trim().toUpperCase();
      filtered = filtered.filter((t) => t.currencyCode === code);
    }
    if (query.isActive !== undefined) {
      filtered = filtered.filter((t) => t.isActive === query.isActive);
    }
    if (query.search !== undefined) {
      const term = query.search.toLowerCase();
      filtered = filtered.filter(
        (t) =>
          t.name.toLowerCase().includes(term) ||
          (t.description?.toLowerCase().includes(term) ?? false),
      );
    }
    return filtered.sort((a, b) => a.name.localeCompare(b.name)).map((t) => structuredClone(t));
  }
}

export function createTestSalaryTemplateService() {
  const componentRepository = new InMemorySalaryComponentRepository();
  const repository = new InMemorySalaryTemplateRepository(componentRepository);
  return {
    componentRepository,
    repository,
    service: new SalaryTemplateService(repository),
  };
}
