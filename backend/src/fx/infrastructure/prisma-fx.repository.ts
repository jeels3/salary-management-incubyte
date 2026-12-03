import { Prisma, type PrismaClient } from "../../generated/prisma/client.js";
import { toIsoDate, toUtcDate } from "../../employees/infrastructure/prisma-employee.repository.js";
import type { Currency } from "../../salary-components/domain/salary-component.types.js";
import { FxError } from "../domain/fx.errors.js";
import type { FxRepository } from "../domain/fx.repository.js";
import type {
  CreateCurrencyInput,
  CreateFxRateInput,
  FxRate,
  FxRateListQuery,
  UpdateCurrencyInput,
} from "../domain/fx.types.js";

type FxRateRecord = Prisma.FxRateGetPayload<object>;

export function mapFxRateRecord(record: FxRateRecord): FxRate {
  return {
    id: record.id,
    currencyCode: record.currencyCode,
    ratePerUsd: record.ratePerUsd.toString(),
    effectiveDate: toIsoDate(record.effectiveDate),
    createdAt: record.createdAt.toISOString(),
  };
}

export class PrismaFxRepository implements FxRepository {
  constructor(private readonly database: Pick<PrismaClient, "currency" | "fxRate">) {}

  async listCurrencies(includeInactive = false): Promise<Currency[]> {
    return this.database.currency.findMany({
      where: includeInactive ? {} : { isActive: true },
      orderBy: { code: "asc" },
      select: { code: true, name: true, decimalPrecision: true, isActive: true },
    });
  }

  async findCurrencyByCode(code: string): Promise<Currency | null> {
    return this.database.currency.findUnique({
      where: { code },
      select: { code: true, name: true, decimalPrecision: true, isActive: true },
    });
  }

  async createCurrency(input: CreateCurrencyInput): Promise<Currency> {
    const existing = await this.database.currency.findUnique({
      where: { code: input.code },
      select: { code: true },
    });
    if (existing) {
      throw new FxError("CURRENCY_ALREADY_EXISTS", `Currency already exists: ${input.code}`);
    }
    try {
      return await this.database.currency.create({
        data: {
          code: input.code,
          name: input.name,
          decimalPrecision: input.decimalPrecision ?? 2,
          isActive: input.isActive ?? true,
        },
        select: { code: true, name: true, decimalPrecision: true, isActive: true },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        throw new FxError("CURRENCY_ALREADY_EXISTS", `Currency already exists: ${input.code}`);
      }
      throw error;
    }
  }

  async updateCurrency(code: string, input: UpdateCurrencyInput): Promise<Currency | null> {
    try {
      return await this.database.currency.update({
        where: { code },
        data: input,
        select: { code: true, name: true, decimalPrecision: true, isActive: true },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") {
        return null;
      }
      throw error;
    }
  }

  async listRates(query: FxRateListQuery): Promise<FxRate[]> {
    const where: Prisma.FxRateWhereInput = {};
    if (query.currencyCode !== undefined) {
      where.currencyCode = query.currencyCode;
    }
    if (query.asOf !== undefined) {
      where.effectiveDate = { lte: toUtcDate(query.asOf) };
    }

    const records = await this.database.fxRate.findMany({
      where,
      orderBy: [{ currencyCode: "asc" }, { effectiveDate: "desc" }],
    });
    return records.map(mapFxRateRecord);
  }

  async findApplicableRate(currencyCode: string, asOfDate: string): Promise<FxRate | null> {
    const record = await this.database.fxRate.findFirst({
      where: {
        currencyCode,
        effectiveDate: { lte: toUtcDate(asOfDate) },
      },
      orderBy: { effectiveDate: "desc" },
    });
    return record ? mapFxRateRecord(record) : null;
  }

  async createRate(input: CreateFxRateInput): Promise<FxRate> {
    const effectiveDate = toUtcDate(input.effectiveDate);
    const existing = await this.database.fxRate.findUnique({
      where: {
        currencyCode_effectiveDate: {
          currencyCode: input.currencyCode,
          effectiveDate,
        },
      },
      select: { id: true },
    });
    if (existing) {
      throw new FxError(
        "FX_RATE_ALREADY_EXISTS",
        `FX rate already exists for ${input.currencyCode} on ${input.effectiveDate}`,
      );
    }

    try {
      const record = await this.database.fxRate.create({
        data: {
          currencyCode: input.currencyCode,
          ratePerUsd: input.ratePerUsd,
          effectiveDate,
        },
      });
      return mapFxRateRecord(record);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        throw new FxError(
          "FX_RATE_ALREADY_EXISTS",
          `FX rate already exists for ${input.currencyCode} on ${input.effectiveDate}`,
        );
      }
      throw error;
    }
  }
}
