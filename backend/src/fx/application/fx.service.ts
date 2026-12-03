import { parseIsoCalendarDate } from "../../employees/domain/employee.validation.js";
import { compareFractions, parseDecimalFraction } from "../../salary-calculation/domain/decimal.js";
import type { Currency } from "../../salary-components/domain/salary-component.types.js";
import { convertLocalToUsd } from "../domain/fx-converter.js";
import { FxError } from "../domain/fx.errors.js";
import type { FxRepository } from "../domain/fx.repository.js";
import type {
  ConvertCurrencyInput,
  CreateCurrencyInput,
  CreateFxRateInput,
  FxConversionResult,
  FxRate,
  FxRateListQuery,
  UpdateCurrencyInput,
} from "../domain/fx.types.js";

const ZERO = { numerator: 0n, denominator: 1n };

function normalizeCurrencyCode(code: string): string {
  const normalized = code.trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(normalized)) {
    throw new FxError("UNSUPPORTED_CURRENCY", "Currency code must be a 3-letter ISO code");
  }
  return normalized;
}

function parseDate(value: string, fieldName: string): string {
  try {
    return parseIsoCalendarDate(value, fieldName);
  } catch {
    throw new FxError("INVALID_EFFECTIVE_DATE", `${fieldName} must be a valid YYYY-MM-DD date`);
  }
}

export class FxService {
  constructor(private readonly repository: FxRepository) {}

  async createCurrency(input: CreateCurrencyInput): Promise<Currency> {
    const code = normalizeCurrencyCode(input.code);
    const name = input.name.trim();
    if (name === "" || name.length > 80) {
      throw new FxError("INVALID_FX_DATA", "Currency name is invalid");
    }
    const decimalPrecision = input.decimalPrecision ?? 2;
    if (!Number.isInteger(decimalPrecision) || decimalPrecision < 0 || decimalPrecision > 4) {
      throw new FxError("INVALID_FX_DATA", "decimalPrecision must be an integer between 0 and 4");
    }
    return this.repository.createCurrency({
      code,
      name,
      decimalPrecision,
      isActive: input.isActive ?? true,
    });
  }

  async updateCurrency(codeInput: string, input: UpdateCurrencyInput): Promise<Currency> {
    const code = normalizeCurrencyCode(codeInput);
    if (code === "USD" && input.isActive === false) {
      throw new FxError("INVALID_FX_DATA", "USD cannot be deactivated as it is the base reporting currency");
    }
    const patch: UpdateCurrencyInput = {};
    if (input.name !== undefined) {
      const name = input.name.trim();
      if (name === "" || name.length > 80) {
        throw new FxError("INVALID_FX_DATA", "Currency name is invalid");
      }
      patch.name = name;
    }
    if (input.decimalPrecision !== undefined) {
      if (!Number.isInteger(input.decimalPrecision) || input.decimalPrecision < 0 || input.decimalPrecision > 4) {
        throw new FxError("INVALID_FX_DATA", "decimalPrecision must be an integer between 0 and 4");
      }
      patch.decimalPrecision = input.decimalPrecision;
    }
    if (input.isActive !== undefined) {
      patch.isActive = input.isActive;
    }
    const updated = await this.repository.updateCurrency(code, patch);
    if (!updated) {
      throw new FxError("CURRENCY_NOT_FOUND", `Currency not found: ${code}`);
    }
    return updated;
  }

  async listRates(query: FxRateListQuery = {}): Promise<FxRate[]> {
    const normalizedQuery: FxRateListQuery = {};
    if (query.currencyCode !== undefined) {
      normalizedQuery.currencyCode = normalizeCurrencyCode(query.currencyCode);
    }
    if (query.asOf !== undefined) {
      normalizedQuery.asOf = parseDate(query.asOf, "asOf");
    }
    return this.repository.listRates(normalizedQuery);
  }

  async createRate(input: CreateFxRateInput): Promise<FxRate> {
    const currencyCode = normalizeCurrencyCode(input.currencyCode);
    if (currencyCode === "USD") {
      throw new FxError("USD_RATE_IS_FIXED", "USD has a fixed conversion rate of 1");
    }
    const currency = await this.repository.findCurrencyByCode(currencyCode);
    if (!currency || !currency.isActive) {
      throw new FxError("UNSUPPORTED_CURRENCY", `Unsupported or inactive currency: ${currencyCode}`);
    }

    let rateFraction;
    try {
      rateFraction = parseDecimalFraction(input.ratePerUsd);
    } catch {
      throw new FxError("INVALID_FX_RATE", "FX rate must be a valid decimal number");
    }
    if (compareFractions(rateFraction, ZERO) <= 0) {
      throw new FxError("INVALID_FX_RATE", "FX rate must be strictly positive");
    }

    const effectiveDate = parseDate(input.effectiveDate, "effectiveDate");
    const ratePerUsd = typeof input.ratePerUsd === "number" ? String(input.ratePerUsd) : input.ratePerUsd.trim();

    return this.repository.createRate({
      currencyCode,
      ratePerUsd,
      effectiveDate,
    });
  }

  async getApplicableRate(
    currencyCodeInput: string,
    asOfInput?: string,
  ): Promise<{
    currencyCode: string;
    ratePerUsd: string;
    effectiveDate: string;
    id: string | null;
    isIdentity: boolean;
  } | null> {
    const currencyCode = normalizeCurrencyCode(currencyCodeInput);
    const asOfDate =
      asOfInput !== undefined ? parseDate(asOfInput, "asOf") : new Date().toISOString().slice(0, 10);

    if (currencyCode === "USD") {
      return {
        id: null,
        currencyCode: "USD",
        ratePerUsd: "1",
        effectiveDate: asOfDate,
        isIdentity: true,
      };
    }

    const rate = await this.repository.findApplicableRate(currencyCode, asOfDate);
    if (!rate) {
      return null;
    }
    return {
      id: rate.id,
      currencyCode: rate.currencyCode,
      ratePerUsd: rate.ratePerUsd,
      effectiveDate: rate.effectiveDate,
      isIdentity: false,
    };
  }

  async convertToUsd(input: ConvertCurrencyInput): Promise<FxConversionResult> {
    const currencyCode = normalizeCurrencyCode(input.currencyCode);
    const currency = await this.repository.findCurrencyByCode(currencyCode);
    if (!currency || !currency.isActive) {
      throw new FxError("UNSUPPORTED_CURRENCY", `Unsupported or inactive currency: ${currencyCode}`);
    }
    const asOfDate = parseDate(input.asOf, "asOf");

    try {
      const parsedAmount = parseDecimalFraction(input.amount);
      if (compareFractions(parsedAmount, ZERO) < 0) {
        throw new FxError("INVALID_FX_DATA", "Amount cannot be negative");
      }
    } catch (error) {
      if (error instanceof FxError) {
        throw error;
      }
      throw new FxError("INVALID_FX_DATA", "Amount must be a valid decimal number");
    }

    const rates = currencyCode === "USD" ? [] : await this.repository.listRates({ currencyCode, asOf: asOfDate });
    return convertLocalToUsd({
      currencyCode,
      amount: input.amount,
      asOfDate,
      rates,
    });
  }
}
