import type { Currency } from "../../salary-components/domain/salary-component.types.js";
import type {
  CreateCurrencyInput,
  CreateFxRateInput,
  FxRate,
  FxRateListQuery,
  UpdateCurrencyInput,
} from "./fx.types.js";

export interface FxRepository {
  listCurrencies(includeInactive?: boolean): Promise<Currency[]>;
  findCurrencyByCode(code: string): Promise<Currency | null>;
  createCurrency(input: CreateCurrencyInput): Promise<Currency>;
  updateCurrency(code: string, input: UpdateCurrencyInput): Promise<Currency | null>;
  listRates(query: FxRateListQuery): Promise<FxRate[]>;
  findApplicableRate(currencyCode: string, asOfDate: string): Promise<FxRate | null>;
  createRate(input: CreateFxRateInput): Promise<FxRate>;
}
