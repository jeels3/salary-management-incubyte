import { parseIsoCalendarDate } from "../../employees/domain/employee.validation.js";
import type { Currency } from "../../salary-components/domain/salary-component.types.js";
import { SalaryStructureError } from "../domain/salary-structure.errors.js";
import type { SalaryStructureRepository } from "../domain/salary-structure.repository.js";
import type {
  AssignSalaryStructureInput,
  ListSalaryStructuresQuery,
  NormalizedStructureComponentSnapshot,
  SalaryStructure,
  SalaryStructureComponentInput,
  UpdateSalaryStructureInput,
} from "../domain/salary-structure.types.js";
import {
  assertCanEditStructure,
  buildStructureComponentSnapshots,
  extractRequestedComponentIds,
  normalizeStructureCurrency,
  planRevisionTimeline,
} from "../domain/salary-structure.validation.js";

export class SalaryStructureService {
  constructor(private readonly repository: SalaryStructureRepository) {}

  private async ensureActiveCurrency(currencyCodeInput: string): Promise<Currency> {
    const currencyCode = normalizeStructureCurrency(currencyCodeInput);
    const currency = await this.repository.findActiveCurrency(currencyCode);
    if (!currency) {
      throw new SalaryStructureError("UNSUPPORTED_CURRENCY", `Unsupported or inactive currency: ${currencyCode}`);
    }
    return currency;
  }

  private async resolveTemplateComponents(
    sourceTemplateId: string | null,
    currency: Currency,
    requireActiveTemplate: boolean,
  ): Promise<SalaryStructureComponentInput[]> {
    if (sourceTemplateId === null) {
      return [];
    }
    const template = await this.repository.findTemplateById(sourceTemplateId);
    if (!template) {
      throw new SalaryStructureError("TEMPLATE_NOT_FOUND", "Salary template not found");
    }
    if (requireActiveTemplate && !template.isActive) {
      throw new SalaryStructureError(
        "INACTIVE_TEMPLATE_NOT_ALLOWED",
        "Inactive templates cannot be newly assigned",
      );
    }
    if (template.currencyCode !== currency.code) {
      throw new SalaryStructureError(
        "TEMPLATE_CURRENCY_MISMATCH",
        `Template currency (${template.currencyCode}) must match salary currency (${currency.code})`,
      );
    }
    return template.components.map((item) => ({
      componentId: item.componentId,
      value: item.value,
      sortOrder: item.sortOrder,
    }));
  }

  private async buildSnapshots(
    requestedItems: SalaryStructureComponentInput[],
    currency: Currency,
  ): Promise<NormalizedStructureComponentSnapshot[]> {
    const componentIds = Array.from(new Set(requestedItems.map((item) => item.componentId)));
    const catalogComponents = await this.repository.findComponentsByIds(componentIds);
    return buildStructureComponentSnapshots(requestedItems, catalogComponents, currency);
  }

  async listEmployeeStructures(
    employeeId: string,
    query: ListSalaryStructuresQuery = {},
  ): Promise<SalaryStructure[]> {
    const employee = await this.repository.findEmployeeById(employeeId);
    if (!employee) {
      throw new SalaryStructureError("EMPLOYEE_NOT_FOUND", "Employee not found");
    }
    return this.repository.listByEmployee(employeeId, query);
  }

  async getApplicableStructure(employeeId: string, asOfInput?: string): Promise<SalaryStructure | null> {
    const employee = await this.repository.findEmployeeById(employeeId);
    if (!employee) {
      throw new SalaryStructureError("EMPLOYEE_NOT_FOUND", "Employee not found");
    }
    let asOfDate: string;
    if (asOfInput === undefined) {
      asOfDate = new Date().toISOString().slice(0, 10);
    } else {
      try {
        asOfDate = parseIsoCalendarDate(asOfInput, "asOf");
      } catch {
        throw new SalaryStructureError("INVALID_EFFECTIVE_DATE", "asOf must be a valid YYYY-MM-DD date");
      }
    }
    return this.repository.findApplicableAsOf(employeeId, asOfDate);
  }

  async getStructureById(id: string): Promise<SalaryStructure> {
    const structure = await this.repository.findById(id);
    if (!structure) {
      throw new SalaryStructureError("STRUCTURE_NOT_FOUND", "Salary structure not found");
    }
    return structure;
  }

  async assignStructure(employeeId: string, input: AssignSalaryStructureInput): Promise<SalaryStructure> {
    const employee = await this.repository.findEmployeeById(employeeId);
    if (!employee) {
      throw new SalaryStructureError("EMPLOYEE_NOT_FOUND", "Employee not found");
    }
    if (employee.status !== "ACTIVE") {
      throw new SalaryStructureError("EMPLOYEE_INACTIVE", "Inactive employees cannot receive new salary revisions");
    }

    const currency = await this.ensureActiveCurrency(input.currencyCode);
    const sourceTemplateId = input.sourceTemplateId ?? null;
    const templateComponents = await this.resolveTemplateComponents(sourceTemplateId, currency, true);

    const existingStructures = await this.repository.listByEmployee(employeeId, { includeInvalidated: false });
    const openPeriod = employee.employmentPeriods.find((period) => period.endDate === null);
    const activePeriodStructures = openPeriod
      ? existingStructures.filter((structure) => structure.employmentPeriodId === openPeriod.id)
      : [];
    const finalizedPeriods = await this.repository.findFinalizedPayrollPeriods(employeeId);

    const timeline = planRevisionTimeline({
      employee,
      currencyCode: currency.code,
      effectiveFromInput: input.effectiveFrom,
      activePeriodStructures,
      finalizedPeriods,
    });

    const requestedItems = extractRequestedComponentIds(input, templateComponents);
    const snapshots = await this.buildSnapshots(requestedItems, currency);

    return this.repository.createRevision({
      employeeId,
      employmentPeriodId: timeline.employmentPeriodId,
      sourceTemplateId,
      currencyCode: currency.code,
      effectiveFrom: timeline.effectiveFrom,
      effectiveTo: timeline.effectiveTo,
      predecessorToClose: timeline.predecessorToClose,
      components: snapshots,
    });
  }

  async updateStructure(id: string, input: UpdateSalaryStructureInput): Promise<SalaryStructure> {
    const existing = await this.repository.findById(id);
    if (!existing) {
      throw new SalaryStructureError("STRUCTURE_NOT_FOUND", "Salary structure not found");
    }
    const employee = await this.repository.findEmployeeById(existing.employeeId);
    if (!employee) {
      throw new SalaryStructureError("EMPLOYEE_NOT_FOUND", "Employee not found");
    }

    const currency = await this.ensureActiveCurrency(input.currencyCode ?? existing.currencyCode);
    const sourceTemplateId =
      input.sourceTemplateId !== undefined ? input.sourceTemplateId : existing.sourceTemplateId;
    const templateChanged =
      input.sourceTemplateId !== undefined && input.sourceTemplateId !== existing.sourceTemplateId;
    const templateComponents = await this.resolveTemplateComponents(
      sourceTemplateId,
      currency,
      templateChanged || input.components === undefined,
    );

    const existingStructures = await this.repository.listByEmployee(existing.employeeId, {
      includeInvalidated: false,
    });
    const openPeriod = employee.employmentPeriods.find((period) => period.endDate === null);
    const activePeriodStructures = openPeriod
      ? existingStructures.filter((structure) => structure.employmentPeriodId === openPeriod.id)
      : [];
    const finalizedPeriods = await this.repository.findFinalizedPayrollPeriods(existing.employeeId);

    const { employmentPeriodId } = assertCanEditStructure({
      existing,
      employee,
      currencyCode: currency.code,
      activePeriodStructures,
      finalizedPeriods,
    });

    const fallbackItems: SalaryStructureComponentInput[] =
      templateComponents.length > 0
        ? templateComponents
        : existing.components
            .filter((item) => item.componentId !== null)
            .map((item) => ({
              componentId: item.componentId!,
              value: item.value,
              sortOrder: item.sortOrder,
            }));

    const requestedItems = extractRequestedComponentIds(
      {
        sourceTemplateId,
        currencyCode: currency.code,
        effectiveFrom: existing.effectiveFrom,
        components: input.components,
      },
      fallbackItems,
    );
    const snapshots = await this.buildSnapshots(requestedItems, currency);

    const replaced = await this.repository.replaceRevision({
      existingStructureId: existing.id,
      employeeId: existing.employeeId,
      employmentPeriodId,
      sourceTemplateId,
      currencyCode: currency.code,
      effectiveFrom: existing.effectiveFrom,
      effectiveTo: existing.effectiveTo,
      components: snapshots,
    });
    if (!replaced) {
      throw new SalaryStructureError("STRUCTURE_NOT_FOUND", "Salary structure not found");
    }
    return replaced;
  }
}
