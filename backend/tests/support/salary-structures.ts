import type { Employee } from "../../src/employees/domain/employee.types.js";
import { calculateMonthlySalary } from "../../src/salary-calculation/domain/salary-calculator.js";
import type { Currency, SalaryComponent } from "../../src/salary-components/domain/salary-component.types.js";
import { SalaryStructureService } from "../../src/salary-structures/application/salary-structure.service.js";
import type { SalaryStructureRepository } from "../../src/salary-structures/domain/salary-structure.repository.js";
import type {
  CreateSalaryStructureData,
  FinalizedPayrollPeriod,
  ListSalaryStructuresQuery,
  ReplaceSalaryStructureData,
  SalaryStructure,
} from "../../src/salary-structures/domain/salary-structure.types.js";
import type { SalaryTemplate } from "../../src/salary-templates/domain/salary-template.types.js";
import { InMemoryEmployeeRepository } from "./employees.js";
import { InMemorySalaryComponentRepository } from "./salary-components.js";
import { InMemorySalaryTemplateRepository } from "./salary-templates.js";

export class InMemorySalaryStructureRepository implements SalaryStructureRepository {
  private readonly structures: SalaryStructure[] = [];
  private readonly finalizedPeriodsByEmployee = new Map<string, FinalizedPayrollPeriod[]>();
  private sequence = 0;

  constructor(
    private readonly employeeRepository = new InMemoryEmployeeRepository(),
    private readonly componentRepository = new InMemorySalaryComponentRepository(),
    private readonly templateRepository = new InMemorySalaryTemplateRepository(componentRepository),
  ) {}

  addFinalizedPayrollPeriod(employeeId: string, periodYear: number, periodMonth: number) {
    const list = this.finalizedPeriodsByEmployee.get(employeeId) ?? [];
    list.push({ periodYear, periodMonth });
    this.finalizedPeriodsByEmployee.set(employeeId, list);
  }

  async findEmployeeById(employeeId: string): Promise<Employee | null> {
    return this.employeeRepository.findById(employeeId);
  }

  async findActiveCurrency(code: string): Promise<Currency | null> {
    return this.componentRepository.findActiveCurrency(code);
  }

  async findTemplateById(templateId: string): Promise<SalaryTemplate | null> {
    return this.templateRepository.findById(templateId);
  }

  async findComponentsByIds(ids: string[]): Promise<SalaryComponent[]> {
    const all = await this.componentRepository.list({});
    const wanted = new Set(ids);
    return all.filter((c) => wanted.has(c.id));
  }

  async findFinalizedPayrollPeriods(employeeId: string): Promise<FinalizedPayrollPeriod[]> {
    return (this.finalizedPeriodsByEmployee.get(employeeId) ?? []).map((p) => ({ ...p }));
  }

  async listByEmployee(employeeId: string, query: ListSalaryStructuresQuery): Promise<SalaryStructure[]> {
    return this.structures
      .filter((s) => s.employeeId === employeeId && (query.includeInvalidated || s.status === "ACTIVE"))
      .sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom) || b.createdAt.localeCompare(a.createdAt))
      .map((s) => structuredClone(s));
  }

  async findApplicableAsOf(employeeId: string, asOfDate: string): Promise<SalaryStructure | null> {
    const found = this.structures
      .filter(
        (s) =>
          s.employeeId === employeeId &&
          s.status === "ACTIVE" &&
          s.effectiveFrom <= asOfDate &&
          (s.effectiveTo === null || s.effectiveTo >= asOfDate),
      )
      .sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom))[0];
    return found ? structuredClone(found) : null;
  }

  async findById(id: string): Promise<SalaryStructure | null> {
    const found = this.structures.find((s) => s.id === id);
    return found ? structuredClone(found) : null;
  }

  private async buildCreatedRecord(
    data: Omit<CreateSalaryStructureData, "predecessorToClose">,
  ): Promise<SalaryStructure> {
    const currency = await this.findActiveCurrency(data.currencyCode);
    const precision = currency?.decimalPrecision ?? 2;
    const calculated = calculateMonthlySalary({
      currencyCode: data.currencyCode,
      currencyPrecision: precision,
      components: data.components.map((item) => ({
        code: item.componentCode,
        name: item.componentName,
        category: item.category,
        calculationType: item.calculationType,
        percentageBasis: item.percentageBasis,
        value: item.value,
      })),
    });

    const sourceTemplate = data.sourceTemplateId ? await this.findTemplateById(data.sourceTemplateId) : null;
    this.sequence += 1;
    const now = new Date(Date.UTC(2026, 0, 1, 0, 0, this.sequence)).toISOString();

    const calculatedByCode = new Map(
      calculated.components.map((component) => [component.code, component]),
    );
    const created: SalaryStructure = {
      id: `50000000-0000-4000-8000-${String(this.sequence).padStart(12, "0")}`,
      employeeId: data.employeeId,
      employmentPeriodId: data.employmentPeriodId,
      sourceTemplateId: data.sourceTemplateId,
      sourceTemplateName: sourceTemplate?.name ?? null,
      currencyCode: data.currencyCode,
      currencyPrecision: precision,
      effectiveFrom: data.effectiveFrom,
      effectiveTo: data.effectiveTo,
      status: "ACTIVE",
      components: data.components.map((item, idx) => {
        const calculatedItem = calculatedByCode.get(item.componentCode.trim().toUpperCase());
        return {
          id: `60000000-0000-4000-8000-${String(this.sequence * 100 + idx + 1).padStart(12, "0")}`,
          ...item,
          baseAmount: calculatedItem?.baseAmount ?? item.value,
          calculatedAmount: calculatedItem?.calculatedAmount ?? item.value,
        };
      }),
      totals: calculated.totals,
      createdAt: now,
      updatedAt: now,
    };
    this.structures.push(created);
    return structuredClone(created);
  }

  async createRevision(data: CreateSalaryStructureData): Promise<SalaryStructure> {
    if (data.predecessorToClose) {
      const prev = this.structures.find((s) => s.id === data.predecessorToClose!.id);
      if (prev) {
        prev.effectiveTo = data.predecessorToClose.effectiveTo;
      }
    }
    return this.buildCreatedRecord(data);
  }

  async replaceRevision(data: ReplaceSalaryStructureData): Promise<SalaryStructure | null> {
    const existing = this.structures.find((s) => s.id === data.existingStructureId);
    if (!existing) {
      return null;
    }
    existing.status = "INVALIDATED";
    return this.buildCreatedRecord(data);
  }
}

export function createTestSalaryStructureService() {
  const employeeRepository = new InMemoryEmployeeRepository();
  const componentRepository = new InMemorySalaryComponentRepository();
  const templateRepository = new InMemorySalaryTemplateRepository(componentRepository);
  const repository = new InMemorySalaryStructureRepository(
    employeeRepository,
    componentRepository,
    templateRepository,
  );
  return {
    employeeRepository,
    componentRepository,
    templateRepository,
    repository,
    service: new SalaryStructureService(repository),
  };
}
