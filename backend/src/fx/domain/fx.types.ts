export interface FxRate {
  id: string;
  currencyCode: string;
  ratePerUsd: string;
  effectiveDate: string;
  createdAt: string;
}

export interface FxConversionResult {
  conversionAvailable: boolean;
  fxRateId: string | null;
  appliedFxRate: string | null;
  effectiveDate: string | null;
  usdAmount: string | null;
}

export interface CreateCurrencyInput {
  code: string;
  name: string;
  decimalPrecision?: number;
  isActive?: boolean;
}

export interface UpdateCurrencyInput {
  name?: string;
  decimalPrecision?: number;
  isActive?: boolean;
}

export interface CreateFxRateInput {
  currencyCode: string;
  ratePerUsd: string | number;
  effectiveDate: string;
}

export interface FxRateListQuery {
  currencyCode?: string;
  asOf?: string;
}

export interface ConvertCurrencyInput {
  currencyCode: string;
  amount: string | number;
  asOf: string;
}

export type FxErrorCode =
  | "INVALID_FX_DATA"
  | "INVALID_FX_RATE"
  | "INVALID_EFFECTIVE_DATE"
  | "UNSUPPORTED_CURRENCY"
  | "CURRENCY_ALREADY_EXISTS"
  | "CURRENCY_NOT_FOUND"
  | "USD_RATE_IS_FIXED"
  | "FX_RATE_ALREADY_EXISTS";
