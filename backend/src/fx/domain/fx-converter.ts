import {
  compareFractions,
  formatScaledUnits,
  parseDecimalFraction,
  roundHalfUpToUnits,
} from "../../salary-calculation/domain/decimal.js";
import { FxError } from "./fx.errors.js";
import type { FxConversionResult, FxRate } from "./fx.types.js";

const ZERO = { numerator: 0n, denominator: 1n };

export function divideAmountByRateToUsd(amount: string | number, ratePerUsd: string | number): string {
  let amountFraction;
  let rateFraction;
  try {
    amountFraction = parseDecimalFraction(amount);
    rateFraction = parseDecimalFraction(ratePerUsd);
  } catch {
    throw new FxError("INVALID_FX_DATA", "Amount and rate must be valid decimal numbers");
  }
  if (compareFractions(rateFraction, ZERO) <= 0) {
    throw new FxError("INVALID_FX_RATE", "FX rate must be strictly positive");
  }
  const quotientFraction = {
    numerator: amountFraction.numerator * rateFraction.denominator,
    denominator: amountFraction.denominator * rateFraction.numerator,
  };
  const usdUnits = roundHalfUpToUnits(quotientFraction, 2);
  return formatScaledUnits(usdUnits, 2);
}

export function selectApplicableFxRate(
  currencyCode: string,
  asOfDate: string,
  rates: FxRate[],
): FxRate | null {
  const normalizedCode = currencyCode.trim().toUpperCase();
  const matching = rates
    .filter((rate) => rate.currencyCode === normalizedCode && rate.effectiveDate <= asOfDate)
    .sort((left, right) => right.effectiveDate.localeCompare(left.effectiveDate));
  return matching[0] ?? null;
}

export function convertLocalToUsd(params: {
  currencyCode: string;
  amount: string | number;
  asOfDate: string;
  rates: FxRate[];
}): FxConversionResult {
  const normalizedCode = params.currencyCode.trim().toUpperCase();
  if (normalizedCode === "USD") {
    return {
      conversionAvailable: true,
      fxRateId: null,
      appliedFxRate: "1",
      effectiveDate: params.asOfDate,
      usdAmount: divideAmountByRateToUsd(params.amount, "1"),
    };
  }

  const applicable = selectApplicableFxRate(normalizedCode, params.asOfDate, params.rates);
  if (!applicable) {
    return {
      conversionAvailable: false,
      fxRateId: null,
      appliedFxRate: null,
      effectiveDate: null,
      usdAmount: null,
    };
  }

  return {
    conversionAvailable: true,
    fxRateId: applicable.id,
    appliedFxRate: applicable.ratePerUsd,
    effectiveDate: applicable.effectiveDate,
    usdAmount: divideAmountByRateToUsd(params.amount, applicable.ratePerUsd),
  };
}
