import { Prisma, type PrismaClient } from "../../generated/prisma/client.js";
import type { Employee } from "../../employees/domain/employee.types.js";
import {
  mapEmployeeRecord,
  toIsoDate,
  toUtcDate,
} from "../../employees/infrastructure/prisma-employee.repository.js";
import { calculateMonthlySalary } from "../../salary-calculation/domain/salary-calculator.js";
import type { Currency, SalaryComponent } from "../../salary-components/domain/salary-component.types.js";
import { mapSalaryComponentRecord } from "../../salary-components/infrastructure/prisma-salary-component.repository.js";
import type { SalaryTemplate } from "../../salary-templates/domain/salary-template.types.js";
import { mapSalaryTemplateRecord } from "../../salary-templates/infrastructure/prisma-salary-template.repository.js";
import { SalaryStructureError } from "../domain/salary-structure.errors.js";
import type { SalaryStructureRepository } from "../domain/salary-structure.repository.js";
import type {
  CreateSalaryStructureData,
  FinalizedPayrollPeriod,
  ListSalaryStructuresQuery,
  ReplaceSalaryStructureData,
  SalaryStructure,
} from "../domain/salary-structure.types.js";

type StructureDatabaseClient = Pick<
  PrismaClient,
  | "employee"
  | "currency"
  | "salaryComponent"
  | "salaryTemplate"
  | "salaryStructure"
  | "salaryStructureComponent"
  | "payrollRecord"
> & { $transaction?: PrismaClient["$transaction"] };

type StructureRecordWithRelations = Prisma.SalaryStructureGetPayload<{
  include: {
    currency: true;
    sourceTemplate: { select: { name: true } };
    components: { orderBy: [{ sortOrder: "asc" }, { id: "asc" }] };
  };
}>;

export function mapSalaryStructureRecord(record: StructureRecordWithRelations): SalaryStructure {
  const calculated = calculateMonthlySalary({
    currencyCode: record.currencyCode,
    currencyPrecision: record.currency.decimalPrecision,
    components: record.components.map((item) => ({
      code: item.componentCode,
      name: item.componentName,
      category: item.category,
      calculationType: item.calculationType,
      percentageBasis: item.percentageBasis,
      value: item.value.toString(),
    })),
  });

  const calculatedByCode = new Map(
    calculated.components.map((component) => [component.code, component]),
  );

  return {
    id: record.id,
    employeeId: record.employeeId,
    employmentPeriodId: record.employmentPeriodId,
    sourceTemplateId: record.sourceTemplateId,
    sourceTemplateName: record.sourceTemplate?.name ?? null,
    currencyCode: record.currencyCode,
    currencyPrecision: record.currency.decimalPrecision,
    effectiveFrom: toIsoDate(record.effectiveFrom),
    effectiveTo: record.effectiveTo ? toIsoDate(record.effectiveTo) : null,
    status: record.status,
    components: record.components.map((item) => {
      const calculatedItem = calculatedByCode.get(item.componentCode.trim().toUpperCase());
      return {
        id: item.id,
        componentId: item.componentId,
        componentCode: item.componentCode,
        componentName: item.componentName,
        category: item.category,
        calculationType: item.calculationType,
        percentageBasis: item.percentageBasis,
        isProratable: item.isProratable,
        value: item.value.toString(),
        baseAmount: calculatedItem?.baseAmount ?? item.value.toString(),
        calculatedAmount: calculatedItem?.calculatedAmount ?? item.value.toString(),
        sortOrder: item.sortOrder,
      };
    }),
    totals: calculated.totals,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}

export class PrismaSalaryStructureRepository implements SalaryStructureRepository {
  constructor(private readonly database: StructureDatabaseClient) {}

  private async runInTransaction<T>(work: (client: StructureDatabaseClient) => Promise<T>): Promise<T> {
    if (this.database.$transaction) {
      return this.database.$transaction((tx) => work(tx));
    }
    return work(this.database);
  }

  async findEmployeeById(employeeId: string): Promise<Employee | null> {
    const record = await this.database.employee.findUnique({
      where: { id: employeeId },
      include: { employmentPeriods: { orderBy: { startDate: "asc" } } },
    });
    return record ? mapEmployeeRecord(record) : null;
  }

  async findActiveCurrency(code: string): Promise<Currency | null> {
    return this.database.currency.findFirst({
      where: { code, isActive: true },
      select: { code: true, name: true, decimalPrecision: true, isActive: true },
    });
  }

  async findTemplateById(templateId: string): Promise<SalaryTemplate | null> {
    const record = await this.database.salaryTemplate.findUnique({
      where: { id: templateId },
      include: {
        components: {
          orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
          include: { component: true },
        },
      },
    });
    return record ? mapSalaryTemplateRecord(record) : null;
  }

  async findComponentsByIds(ids: string[]): Promise<SalaryComponent[]> {
    if (ids.length === 0) {
      return [];
    }
    const records = await this.database.salaryComponent.findMany({
      where: { id: { in: ids } },
    });
    return records.map(mapSalaryComponentRecord);
  }

  async findFinalizedPayrollPeriods(employeeId: string): Promise<FinalizedPayrollPeriod[]> {
    return this.database.payrollRecord.findMany({
      where: { employeeId, status: "FINALIZED" },
      select: { periodYear: true, periodMonth: true },
    });
  }

  async listByEmployee(employeeId: string, query: ListSalaryStructuresQuery): Promise<SalaryStructure[]> {
    const records = await this.database.salaryStructure.findMany({
      where: {
        employeeId,
        ...(query.includeInvalidated ? {} : { status: "ACTIVE" }),
      },
      orderBy: [{ effectiveFrom: "desc" }, { createdAt: "desc" }],
      include: {
        currency: true,
        sourceTemplate: { select: { name: true } },
        components: { orderBy: [{ sortOrder: "asc" }, { id: "asc" }] },
      },
    });
    return records.map(mapSalaryStructureRecord);
  }

  async findApplicableAsOf(employeeId: string, asOfDate: string): Promise<SalaryStructure | null> {
    const target = toUtcDate(asOfDate);
    const record = await this.database.salaryStructure.findFirst({
      where: {
        employeeId,
        status: "ACTIVE",
        effectiveFrom: { lte: target },
        OR: [{ effectiveTo: null }, { effectiveTo: { gte: target } }],
      },
      orderBy: [{ effectiveFrom: "desc" }, { createdAt: "desc" }],
      include: {
        currency: true,
        sourceTemplate: { select: { name: true } },
        components: { orderBy: [{ sortOrder: "asc" }, { id: "asc" }] },
      },
    });
    return record ? mapSalaryStructureRecord(record) : null;
  }

  async findById(id: string): Promise<SalaryStructure | null> {
    const record = await this.database.salaryStructure.findUnique({
      where: { id },
      include: {
        currency: true,
        sourceTemplate: { select: { name: true } },
        components: { orderBy: [{ sortOrder: "asc" }, { id: "asc" }] },
      },
    });
    return record ? mapSalaryStructureRecord(record) : null;
  }

  private mapComponentCreateInput(data: CreateSalaryStructureData["components"]) {
    return data.map((item) => ({
      componentId: item.componentId,
      componentCode: item.componentCode,
      componentName: item.componentName,
      category: item.category,
      calculationType: item.calculationType,
      percentageBasis: item.percentageBasis,
      isProratable: item.isProratable,
      value: item.value,
      sortOrder: item.sortOrder,
    }));
  }

  async createRevision(data: CreateSalaryStructureData): Promise<SalaryStructure> {
    try {
      return await this.runInTransaction(async (client) => {
        if (data.predecessorToClose) {
          await client.salaryStructure.update({
            where: { id: data.predecessorToClose.id },
            data: { effectiveTo: toUtcDate(data.predecessorToClose.effectiveTo) },
          });
        }

        const created = await client.salaryStructure.create({
          data: {
            employeeId: data.employeeId,
            employmentPeriodId: data.employmentPeriodId,
            sourceTemplateId: data.sourceTemplateId,
            currencyCode: data.currencyCode,
            effectiveFrom: toUtcDate(data.effectiveFrom),
            effectiveTo: data.effectiveTo ? toUtcDate(data.effectiveTo) : null,
            status: "ACTIVE",
            components: {
              create: this.mapComponentCreateInput(data.components),
            },
          },
          include: {
            currency: true,
            sourceTemplate: { select: { name: true } },
            components: { orderBy: [{ sortOrder: "asc" }, { id: "asc" }] },
          },
        });
        return mapSalaryStructureRecord(created);
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        (error.code === "P2002" || error.message.includes("excl_salary_structures_no_overlap"))
      ) {
        throw new SalaryStructureError("OVERLAPPING_REVISION", "Salary revision overlaps an existing structure");
      }
      throw error;
    }
  }

  async replaceRevision(data: ReplaceSalaryStructureData): Promise<SalaryStructure | null> {
    try {
      return await this.runInTransaction(async (client) => {
        const existing = await client.salaryStructure.findUnique({
          where: { id: data.existingStructureId },
          select: { id: true, status: true },
        });
        if (!existing) {
          return null;
        }
        if (existing.status !== "ACTIVE") {
          throw new SalaryStructureError(
            "STRUCTURE_ALREADY_INVALIDATED",
            "Invalidated salary structures cannot be edited",
          );
        }

        const finalizedCount = await client.payrollRecord.count({
          where: { salaryStructureId: data.existingStructureId, status: "FINALIZED" },
        });
        if (finalizedCount > 0) {
          throw new SalaryStructureError(
            "FINALIZED_PERIOD_CONFLICT",
            "Cannot edit a salary structure that covers finalized payroll",
          );
        }

        await client.salaryStructure.update({
          where: { id: data.existingStructureId },
          data: { status: "INVALIDATED" },
        });

        const created = await client.salaryStructure.create({
          data: {
            employeeId: data.employeeId,
            employmentPeriodId: data.employmentPeriodId,
            sourceTemplateId: data.sourceTemplateId,
            currencyCode: data.currencyCode,
            effectiveFrom: toUtcDate(data.effectiveFrom),
            effectiveTo: data.effectiveTo ? toUtcDate(data.effectiveTo) : null,
            status: "ACTIVE",
            components: {
              create: this.mapComponentCreateInput(data.components),
            },
          },
          include: {
            currency: true,
            sourceTemplate: { select: { name: true } },
            components: { orderBy: [{ sortOrder: "asc" }, { id: "asc" }] },
          },
        });
        return mapSalaryStructureRecord(created);
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        (error.code === "P2002" || error.message.includes("excl_salary_structures_no_overlap"))
      ) {
        throw new SalaryStructureError("OVERLAPPING_REVISION", "Salary revision overlaps an existing structure");
      }
      throw error;
    }
  }
}
