import { Prisma, type PrismaClient } from "../../generated/prisma/client.js";
import type { Currency, SalaryComponent } from "../../salary-components/domain/salary-component.types.js";
import { mapSalaryComponentRecord } from "../../salary-components/infrastructure/prisma-salary-component.repository.js";
import { SalaryTemplateError } from "../domain/salary-template.errors.js";
import type { SalaryTemplateRepository } from "../domain/salary-template.repository.js";
import type {
  NormalizedSalaryTemplateData,
  SalaryTemplate,
  SalaryTemplateListQuery,
} from "../domain/salary-template.types.js";

type TemplateRecordWithComponents = Prisma.SalaryTemplateGetPayload<{
  include: {
    components: {
      orderBy: [{ sortOrder: "asc" }, { id: "asc" }];
      include: { component: true };
    };
  };
}>;

export function mapSalaryTemplateRecord(record: TemplateRecordWithComponents): SalaryTemplate {
  return {
    id: record.id,
    name: record.name,
    description: record.description,
    currencyCode: record.currencyCode,
    isActive: record.isActive,
    components: record.components.map((item) => ({
      id: item.id,
      componentId: item.componentId,
      componentCode: item.component.code,
      componentName: item.component.name,
      category: item.component.category,
      calculationType: item.component.calculationType,
      percentageBasis: item.component.percentageBasis,
      isProratable: item.component.isProratable,
      isActive: item.component.isActive,
      value: item.value.toString(),
      sortOrder: item.sortOrder,
    })),
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}

function mapUniqueTemplateError(error: unknown): never {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
    throw new SalaryTemplateError("TEMPLATE_NAME_ALREADY_EXISTS", "Template name already exists");
  }
  throw error;
}

export class PrismaSalaryTemplateRepository implements SalaryTemplateRepository {
  constructor(
    private readonly database: Pick<
      PrismaClient,
      "currency" | "salaryComponent" | "salaryTemplate" | "salaryTemplateComponent"
    > & { $transaction?: PrismaClient["$transaction"] },
  ) {}

  async findActiveCurrency(code: string): Promise<Currency | null> {
    return this.database.currency.findFirst({
      where: { code, isActive: true },
      select: { code: true, name: true, decimalPrecision: true, isActive: true },
    });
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

  async create(data: NormalizedSalaryTemplateData): Promise<SalaryTemplate> {
    const existing = await this.database.salaryTemplate.findFirst({
      where: { name: { equals: data.name, mode: "insensitive" } },
      select: { id: true },
    });
    if (existing) {
      throw new SalaryTemplateError("TEMPLATE_NAME_ALREADY_EXISTS", "Template name already exists");
    }
    try {
      const record = await this.database.salaryTemplate.create({
        data: {
          name: data.name,
          description: data.description,
          currencyCode: data.currencyCode,
          isActive: data.isActive,
          components: {
            create: data.components.map((item) => ({
              componentId: item.componentId,
              value: item.value,
              sortOrder: item.sortOrder,
            })),
          },
        },
        include: {
          components: {
            orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
            include: { component: true },
          },
        },
      });
      return mapSalaryTemplateRecord(record);
    } catch (error) {
      mapUniqueTemplateError(error);
    }
  }

  async findById(id: string): Promise<SalaryTemplate | null> {
    const record = await this.database.salaryTemplate.findUnique({
      where: { id },
      include: {
        components: {
          orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
          include: { component: true },
        },
      },
    });
    return record ? mapSalaryTemplateRecord(record) : null;
  }

  async update(id: string, data: NormalizedSalaryTemplateData): Promise<SalaryTemplate | null> {
    const duplicate = await this.database.salaryTemplate.findFirst({
      where: {
        name: { equals: data.name, mode: "insensitive" },
        id: { not: id },
      },
      select: { id: true },
    });
    if (duplicate) {
      throw new SalaryTemplateError("TEMPLATE_NAME_ALREADY_EXISTS", "Template name already exists");
    }
    try {
      const record = await this.database.salaryTemplate.update({
        where: { id },
        data: {
          name: data.name,
          description: data.description,
          currencyCode: data.currencyCode,
          isActive: data.isActive,
          components: {
            deleteMany: {},
            create: data.components.map((item) => ({
              componentId: item.componentId,
              value: item.value,
              sortOrder: item.sortOrder,
            })),
          },
        },
        include: {
          components: {
            orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
            include: { component: true },
          },
        },
      });
      return mapSalaryTemplateRecord(record);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") {
        return null;
      }
      mapUniqueTemplateError(error);
    }
  }

  async list(query: SalaryTemplateListQuery): Promise<SalaryTemplate[]> {
    const where: Prisma.SalaryTemplateWhereInput = {};
    if (query.currencyCode !== undefined) {
      where.currencyCode = query.currencyCode.trim().toUpperCase();
    }
    if (query.isActive !== undefined) {
      where.isActive = query.isActive;
    }
    if (query.search !== undefined) {
      where.OR = [
        { name: { contains: query.search, mode: "insensitive" } },
        { description: { contains: query.search, mode: "insensitive" } },
      ];
    }

    const records = await this.database.salaryTemplate.findMany({
      where,
      orderBy: [{ name: "asc" }],
      include: {
        components: {
          orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
          include: { component: true },
        },
      },
    });
    return records.map(mapSalaryTemplateRecord);
  }
}
