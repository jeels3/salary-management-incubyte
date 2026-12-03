import { divideAmountByRateToUsd } from "../../fx/domain/fx-converter.js";
import {
  formatScaledUnits,
  multiplyFractions,
  parseDecimalFraction,
  percentageOf,
  roundHalfUpToUnits,
  unitsToFraction,
  type DecimalFraction,
} from "../../salary-calculation/domain/decimal.js";
import { calculateMonthlySalary } from "../../salary-calculation/domain/salary-calculator.js";
import { SalaryCalculationError } from "../../salary-calculation/domain/salary-calculation.errors.js";
import { computePaidDays, getDaysInMonth } from "./payroll-calendar.js";
import { PayrollError } from "./payroll.errors.js";
import type {
  CalculatedPayrollComponent,
  PayrollCalculationInput,
  PayrollCalculationResult,
  PayrollComponentInput,
} from "./payroll.types.js";

function toUsdOrNull(amount: string, ratePerUsd: string | null): string | null {
  return ratePerUsd === null ? null : divideAmountByRateToUsd(amount, ratePerUsd);
}

function buildBaseline(input: PayrollCalculationInput): {
  fullGrossFraction: DecimalFraction;
  fullBasicFraction: DecimalFraction;
  basicIsProratable: boolean;
} {
  let fullMonthlyGross: string;
  try {
    const fullResult = calculateMonthlySalary({
      currencyCode: input.currencyCode,
      currencyPrecision: input.currencyPrecision,
      components: input.components.map((component) => ({
        code: component.code,
        name: component.name,
        category: component.category,
        calculationType: component.calculationType,
        percentageBasis: component.percentageBasis,
        value: component.value,
      })),
    });
    fullMonthlyGross = fullResult.totals.gross;
  } catch (error) {
    if (error instanceof SalaryCalculationError) {
      if (error.code === "DEDUCTIONS_EXCEED_GROSS") {
        throw new PayrollError("DEDUCTIONS_EXCEED_GROSS", error.message);
      }
      throw new PayrollError("INVALID_CALCULATION", error.message);
    }
    throw error;
  }

  const basicComponent = input.components.find((c) => c.code.trim().toUpperCase() === "BASIC");
  if (!basicComponent) {
    throw new PayrollError("INVALID_CALCULATION", "BASIC component is required");
  }

  return {
    fullGrossFraction: parseDecimalFraction(fullMonthlyGross),
    fullBasicFraction: parseDecimalFraction(basicComponent.value),
    basicIsProratable: basicComponent.isProratable,
  };
}

function computeComponentAmounts(params: {
  component: PayrollComponentInput;
  currencyPrecision: number;
  prorationRatio: DecimalFraction;
  fullBasicFraction: DecimalFraction;
  proratedBasicFraction: DecimalFraction;
  basicIsProratable: boolean;
  fullGrossFraction: DecimalFraction;
  actualGrossFraction: DecimalFraction | null;
  appliedFxRate: string | null;
}): { units: bigint; calculated: CalculatedPayrollComponent } {
  const {
    component,
    currencyPrecision,
    prorationRatio,
    fullBasicFraction,
    proratedBasicFraction,
    basicIsProratable,
    fullGrossFraction,
    actualGrossFraction,
    appliedFxRate,
  } = params;

  const valueFraction = parseDecimalFraction(component.value);
  let baseFraction: DecimalFraction;
  let rawAmount: DecimalFraction;

  if (component.calculationType === "FIXED") {
    baseFraction = valueFraction;
    rawAmount = component.isProratable
      ? multiplyFractions(valueFraction, prorationRatio)
      : valueFraction;
  } else if (component.percentageBasis === "GROSS") {
    baseFraction = component.isProratable
      ? (actualGrossFraction ?? fullGrossFraction)
      : fullGrossFraction;
    rawAmount = percentageOf(baseFraction, valueFraction);
  } else {
    if (!component.isProratable) {
      baseFraction = fullBasicFraction;
      rawAmount = percentageOf(baseFraction, valueFraction);
    } else if (basicIsProratable) {
      baseFraction = proratedBasicFraction;
      rawAmount = percentageOf(baseFraction, valueFraction);
    } else {
      baseFraction = fullBasicFraction;
      rawAmount = multiplyFractions(percentageOf(baseFraction, valueFraction), prorationRatio);
    }
  }

  const units = roundHalfUpToUnits(rawAmount, currencyPrecision);
  const baseUnits = roundHalfUpToUnits(baseFraction, currencyPrecision);

  const calculatedAmount = formatScaledUnits(units, currencyPrecision);
  return {
    units,
    calculated: {
      componentCode: component.code.trim().toUpperCase(),
      componentName: component.name.trim(),
      category: component.category,
      calculationType: component.calculationType,
      percentageBasis: component.percentageBasis,
      isProratable: component.isProratable,
      configuredValue: component.value.trim(),
      baseAmount: formatScaledUnits(baseUnits, currencyPrecision),
      calculatedAmount,
      calculatedAmountUsd: toUsdOrNull(calculatedAmount, appliedFxRate),
      sortOrder: component.sortOrder,
    },
  };
}

function buildZeroPayrollResult(params: {
  input: PayrollCalculationInput;
  unpaidLeaveDays: string;
  paidDays: string;
  fxRateId: string | null;
  appliedFxRate: string | null;
  orderedComponents: PayrollComponentInput[];
}): PayrollCalculationResult {
  const { input, unpaidLeaveDays, paidDays, fxRateId, appliedFxRate, orderedComponents } = params;
  const zeroAmount = formatScaledUnits(0n, input.currencyPrecision);
  const zeroUsd = toUsdOrNull(zeroAmount, appliedFxRate);
  return {
    eligibleDays: input.eligibleDays,
    unpaidLeaveDays,
    paidDays,
    calendarDaysInMonth: input.calendarDaysInMonth,
    currencyCode: input.currencyCode.trim().toUpperCase(),
    fxRateId,
    appliedFxRate,
    grossAmount: zeroAmount,
    deductionsAmount: zeroAmount,
    netAmount: zeroAmount,
    employerContributionsAmount: zeroAmount,
    ctcAmount: zeroAmount,
    grossUsd: zeroUsd,
    deductionsUsd: zeroUsd,
    netUsd: zeroUsd,
    employerContributionsUsd: zeroUsd,
    ctcUsd: zeroUsd,
    components: orderedComponents.map((component) => ({
      componentCode: component.code.trim().toUpperCase(),
      componentName: component.name.trim(),
      category: component.category,
      calculationType: component.calculationType,
      percentageBasis: component.percentageBasis,
      isProratable: component.isProratable,
      configuredValue: component.value.trim(),
      baseAmount: zeroAmount,
      calculatedAmount: zeroAmount,
      calculatedAmountUsd: zeroUsd,
      sortOrder: component.sortOrder,
    })),
  };
}

export function calculateMonthlyPayroll(input: PayrollCalculationInput): PayrollCalculationResult {
  const expectedDays = getDaysInMonth(input.periodYear, input.periodMonth);
  if (input.calendarDaysInMonth !== expectedDays) {
    throw new PayrollError("INVALID_PAYROLL_PERIOD", "Calendar days do not match payroll period");
  }
  if (!Number.isInteger(input.eligibleDays) || input.eligibleDays <= 0 || input.eligibleDays > expectedDays) {
    throw new PayrollError("EMPLOYEE_NOT_ELIGIBLE", "Employee has no eligible days in payroll period");
  }

  const { unpaidLeaveDays, paidDays, paidHalfDayUnits, paidDayFraction } = computePaidDays(
    input.eligibleDays,
    input.unpaidLeaveDays ?? "0",
  );

  const { fullGrossFraction, fullBasicFraction, basicIsProratable } = buildBaseline(input);
  const appliedFxRate = input.applicableFxRate?.ratePerUsd ?? null;
  const fxRateId = input.applicableFxRate?.id ?? null;
  const orderedComponents = [...input.components].sort((a, b) => a.sortOrder - b.sortOrder);

  if (paidHalfDayUnits === 0n) {
    return buildZeroPayrollResult({
      input,
      unpaidLeaveDays,
      paidDays,
      fxRateId,
      appliedFxRate,
      orderedComponents,
    });
  }

  const prorationRatio: DecimalFraction = {
    numerator: paidDayFraction.numerator,
    denominator: paidDayFraction.denominator * BigInt(input.calendarDaysInMonth),
  };
  const proratedBasicFraction = basicIsProratable
    ? multiplyFractions(fullBasicFraction, prorationRatio)
    : fullBasicFraction;
  const earnings = orderedComponents.filter((c) => c.category === "EARNING");
  const nonEarnings = orderedComponents.filter((c) => c.category !== "EARNING");

  const calculatedBySort = new Map<number, CalculatedPayrollComponent>();
  let grossUnits = 0n;

  for (const earning of earnings) {
    const { units, calculated } = computeComponentAmounts({
      component: earning,
      currencyPrecision: input.currencyPrecision,
      prorationRatio,
      fullBasicFraction,
      proratedBasicFraction,
      basicIsProratable,
      fullGrossFraction,
      actualGrossFraction: null,
      appliedFxRate,
    });
    calculatedBySort.set(earning.sortOrder, calculated);
    grossUnits += units;
  }

  const actualGrossFraction = unitsToFraction(grossUnits, input.currencyPrecision);
  let deductionsUnits = 0n;
  let employerContributionsUnits = 0n;

  for (const component of nonEarnings) {
    const { units, calculated } = computeComponentAmounts({
      component,
      currencyPrecision: input.currencyPrecision,
      prorationRatio,
      fullBasicFraction,
      proratedBasicFraction,
      basicIsProratable,
      fullGrossFraction,
      actualGrossFraction,
      appliedFxRate,
    });
    calculatedBySort.set(component.sortOrder, calculated);
    if (component.category === "DEDUCTION") {
      deductionsUnits += units;
    } else {
      employerContributionsUnits += units;
    }
  }

  if (deductionsUnits > grossUnits) {
    throw new PayrollError("DEDUCTIONS_EXCEED_GROSS", "Total deductions cannot exceed gross salary");
  }

  const netUnits = grossUnits - deductionsUnits;
  const ctcUnits = grossUnits + employerContributionsUnits;

  const grossAmount = formatScaledUnits(grossUnits, input.currencyPrecision);
  const deductionsAmount = formatScaledUnits(deductionsUnits, input.currencyPrecision);
  const netAmount = formatScaledUnits(netUnits, input.currencyPrecision);
  const employerContributionsAmount = formatScaledUnits(
    employerContributionsUnits,
    input.currencyPrecision,
  );
  const ctcAmount = formatScaledUnits(ctcUnits, input.currencyPrecision);

  const components = orderedComponents.map((component) => calculatedBySort.get(component.sortOrder)!);

  return {
    eligibleDays: input.eligibleDays,
    unpaidLeaveDays,
    paidDays,
    calendarDaysInMonth: input.calendarDaysInMonth,
    currencyCode: input.currencyCode.trim().toUpperCase(),
    fxRateId,
    appliedFxRate,
    grossAmount,
    deductionsAmount,
    netAmount,
    employerContributionsAmount,
    ctcAmount,
    grossUsd: toUsdOrNull(grossAmount, appliedFxRate),
    deductionsUsd: toUsdOrNull(deductionsAmount, appliedFxRate),
    netUsd: toUsdOrNull(netAmount, appliedFxRate),
    employerContributionsUsd: toUsdOrNull(employerContributionsAmount, appliedFxRate),
    ctcUsd: toUsdOrNull(ctcAmount, appliedFxRate),
    components,
  };
}
