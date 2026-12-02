import { Prisma, type PrismaClient } from "../../generated/prisma/client.js";
import { SalaryComponentError } from "../domain/salary-component.errors.js";
import type { SalaryComponentRepository } from "../domain/salary-component.repository.js";
import type {
  Currency,
  NormalizedSalaryComponentData,
  SalaryComponent,
  SalaryComponentListQuery,
} from "../domain/salary-component.types.js";

type SalaryComponentRecord = Prisma.SalaryComponentGetPayload<object>;

export function mapSalaryComponentRecord(record: SalaryComponentRecord): SalaryComponent {
  return {
    id: record.id,
    code: record.code,
    name: record.name,
    description: record.description,
    category: record.category,
    calculationType: record.calculationType,
    percentageBasis: record.percentageBasis,
    defaultValue: record.defaultValue.toString(),
    defaultCurrencyCode: record.defaultCurrencyCode,
    isProratable: record.isProratable,
    isActive: record.isActive,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}

function mapUniqueCodeError(error: unknown): never {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
    throw new SalaryComponentError("COMPONENT_CODE_ALREADY_EXISTS", "Component code already exists");
  }
  throw error;
}

export class PrismaSalaryComponentRepository implements SalaryComponentRepository {
  constructor(private readonly database: Pick<PrismaClient, "currency" | "salaryComponent">) {}

  async listCurrencies(includeInactive = false): Promise<Currency[]> {
    return this.database.currency.findMany({
      where: includeInactive ? {} : { isActive: true },
      orderBy: { code: "asc" },
      select: {
        code: true,
        name: true,
        decimalPrecision: true,
        isActive: true,
      },
    });
  }

  async findActiveCurrency(code: string): Promise<Currency | null> {
    return this.database.currency.findFirst({
      where: { code, isActive: true },
      select: {
        code: true,
        name: true,
        decimalPrecision: true,
        isActive: true,
      },
    });
  }

  async create(data: NormalizedSalaryComponentData): Promise<SalaryComponent> {
    const existing = await this.database.salaryComponent.findFirst({
      where: { code: { equals: data.code, mode: "insensitive" } },
      select: { id: true },
    });
    if (existing) {
      throw new SalaryComponentError("COMPONENT_CODE_ALREADY_EXISTS", "Component code already exists");
    }
    try {
      const record = await this.database.salaryComponent.create({ data });
      return mapSalaryComponentRecord(record);
    } catch (error) {
      mapUniqueCodeError(error);
    }
  }

  async findById(id: string): Promise<SalaryComponent | null> {
    const record = await this.database.salaryComponent.findUnique({ where: { id } });
    return record ? mapSalaryComponentRecord(record) : null;
  }

  async update(id: string, data: NormalizedSalaryComponentData): Promise<SalaryComponent | null> {
    const duplicate = await this.database.salaryComponent.findFirst({
      where: {
        code: { equals: data.code, mode: "insensitive" },
        id: { not: id },
      },
      select: { id: true },
    });
    if (duplicate) {
      throw new SalaryComponentError("COMPONENT_CODE_ALREADY_EXISTS", "Component code already exists");
    }
    try {
      const record = await this.database.salaryComponent.update({
        where: { id },
        data,
      });
      return mapSalaryComponentRecord(record);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") {
        return null;
      }
      mapUniqueCodeError(error);
    }
  }

  async list(query: SalaryComponentListQuery): Promise<SalaryComponent[]> {
    const where: Prisma.SalaryComponentWhereInput = {};
    if (query.category !== undefined) {
      where.category = query.category;
    }
    if (query.calculationType !== undefined) {
      where.calculationType = query.calculationType;
    }
    if (query.isActive !== undefined) {
      where.isActive = query.isActive;
    }
    if (query.search !== undefined) {
      where.OR = [
        { code: { contains: query.search, mode: "insensitive" } },
        { name: { contains: query.search, mode: "insensitive" } },
      ];
    }

    const records = await this.database.salaryComponent.findMany({
      where,
      orderBy: [{ code: "asc" }],
    });
    return records.map(mapSalaryComponentRecord);
  }
}
