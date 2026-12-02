import { FxService } from "../../src/fx/application/fx.service.js";
import { FxError } from "../../src/fx/domain/fx.errors.js";
import type { FxRepository } from "../../src/fx/domain/fx.repository.js";
import type {
  CreateCurrencyInput,
  CreateFxRateInput,
  FxRate,
  FxRateListQuery,
  UpdateCurrencyInput,
} from "../../src/fx/domain/fx.types.js";
import type { Currency } from "../../src/salary-components/domain/salary-component.types.js";

export class InMemoryFxRepository implements FxRepository {
  private readonly currencies: Currency[] = [
    { code: "USD", name: "US Dollar", decimalPrecision: 2, isActive: true },
    { code: "INR", name: "Indian Rupee", decimalPrecision: 2, isActive: true },
    { code: "EUR", name: "Euro", decimalPrecision: 2, isActive: true },
  ];

  private readonly rates: FxRate[] = [];
  private sequence = 0;

  async listCurrencies(includeInactive = false): Promise<Currency[]> {
    return this.currencies
      .filter((c) => includeInactive || c.isActive)
      .sort((a, b) => a.code.localeCompare(b.code))
      .map((c) => ({ ...c }));
  }

  async findCurrencyByCode(code: string): Promise<Currency | null> {
    const found = this.currencies.find((c) => c.code === code);
    return found ? { ...found } : null;
  }

  async createCurrency(input: CreateCurrencyInput): Promise<Currency> {
    if (this.currencies.some((c) => c.code === input.code)) {
      throw new FxError("CURRENCY_ALREADY_EXISTS", `Currency already exists: ${input.code}`);
    }
    const created: Currency = {
      code: input.code,
      name: input.name,
      decimalPrecision: input.decimalPrecision ?? 2,
      isActive: input.isActive ?? true,
    };
    this.currencies.push(created);
    return { ...created };
  }

  async updateCurrency(code: string, input: UpdateCurrencyInput): Promise<Currency | null> {
    const existing = this.currencies.find((c) => c.code === code);
    if (!existing) {
      return null;
    }
    Object.assign(existing, input);
    return { ...existing };
  }

  async listRates(query: FxRateListQuery): Promise<FxRate[]> {
    let filtered = this.rates.slice();
    if (query.currencyCode !== undefined) {
      filtered = filtered.filter((r) => r.currencyCode === query.currencyCode);
    }
    if (query.asOf !== undefined) {
      filtered = filtered.filter((r) => r.effectiveDate <= query.asOf!);
    }
    return filtered
      .sort((a, b) =>
        a.currencyCode !== b.currencyCode
          ? a.currencyCode.localeCompare(b.currencyCode)
          : b.effectiveDate.localeCompare(a.effectiveDate),
      )
      .map((r) => ({ ...r }));
  }

  async findApplicableRate(currencyCode: string, asOfDate: string): Promise<FxRate | null> {
    const matching = this.rates
      .filter((r) => r.currencyCode === currencyCode && r.effectiveDate <= asOfDate)
      .sort((a, b) => b.effectiveDate.localeCompare(a.effectiveDate));
    return matching[0] ? { ...matching[0] } : null;
  }

  async createRate(input: CreateFxRateInput): Promise<FxRate> {
    if (
      this.rates.some(
        (r) => r.currencyCode === input.currencyCode && r.effectiveDate === input.effectiveDate,
      )
    ) {
      throw new FxError(
        "FX_RATE_ALREADY_EXISTS",
        `FX rate already exists for ${input.currencyCode} on ${input.effectiveDate}`,
      );
    }
    this.sequence += 1;
    const created: FxRate = {
      id: `70000000-0000-4000-8000-${String(this.sequence).padStart(12, "0")}`,
      currencyCode: input.currencyCode,
      ratePerUsd: String(input.ratePerUsd),
      effectiveDate: input.effectiveDate,
      createdAt: new Date(Date.UTC(2026, 0, 1, 0, 0, this.sequence)).toISOString(),
    };
    this.rates.push(created);
    return { ...created };
  }
}

export function createTestFxService() {
  const repository = new InMemoryFxRepository();
  return { repository, service: new FxService(repository) };
}
