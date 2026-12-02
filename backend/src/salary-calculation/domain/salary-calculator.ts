import {
  compareFractions,
  formatScaledUnits,
  parseDecimalFraction,
  percentageOf,
  roundHalfUpToUnits,
  unitsToFraction,
  type DecimalFraction,
} from "./decimal.js";
import { SalaryCalculationError } from "./salary-calculation.errors.js";
import type {
  CalculatedSalaryComponent,
  SalaryCalculationInput,
  SalaryCalculationResult,
  SalaryComponentInput,
} from "./salary-calculation.types.js";

const ZERO: DecimalFraction = { numerator: 0n, denominator: 1n };

interface NormalizedComponent {
  code: string;
  name: string;
  category: SalaryComponentInput["category"];
  calculationType: SalaryComponentInput["calculationType"];
  percentageBasis: SalaryComponentInput["percentageBasis"];
  fractionValue: DecimalFraction;
  configuredValue: string;
}

function parseNonNegativeValue(value: string | number, code: string): DecimalFraction {
  let fraction: DecimalFraction;
  try {
    fraction = parseDecimalFraction(value);
  } catch {
    throw new SalaryCalculationError("INVALID_CALCULATION_INPUT", `Invalid value for component ${code}`);
  }
  if (compareFractions(fraction, ZERO) < 0) {
    throw new SalaryCalculationError("NEGATIVE_COMPONENT_VALUE", `Component ${code} cannot be negative`);
  }
  return fraction;
}

function normalizeAndValidateComponents(components: SalaryComponentInput[]): {
  basic: NormalizedComponent;
  earnings: NormalizedComponent[];
  deductionsAndEmployer: NormalizedComponent[];
} {
  const seenCodes = new Set<string>();
  const earnings: NormalizedComponent[] = [];
  const deductionsAndEmployer: NormalizedComponent[] = [];
  let basic: NormalizedComponent | null = null;

  for (const component of components) {
    const code = component.code.trim().toUpperCase();
    const name = component.name.trim();
    if (code === "" || name === "") {
      throw new SalaryCalculationError("INVALID_CALCULATION_INPUT", "Component code and name are required");
    }
    if (seenCodes.has(code)) {
      throw new SalaryCalculationError("DUPLICATE_COMPONENT_CODE", `Duplicate component code: ${code}`);
    }
    seenCodes.add(code);

    const fractionValue = parseNonNegativeValue(component.value, code);

    if (component.calculationType === "FIXED" && component.percentageBasis !== null) {
      throw new SalaryCalculationError(
        "INVALID_PERCENTAGE_BASIS",
        `Fixed component ${code} must not define a percentage basis`,
      );
    }
    if (component.calculationType === "PERCENTAGE") {
      if (component.percentageBasis !== "BASIC" && component.percentageBasis !== "GROSS") {
        throw new SalaryCalculationError(
          "INVALID_PERCENTAGE_BASIS",
          `Percentage component ${code} requires a valid basis`,
        );
      }
      if (component.category === "EARNING" && component.percentageBasis === "GROSS") {
        throw new SalaryCalculationError(
          "INVALID_PERCENTAGE_BASIS",
          `Earning component ${code} cannot use GROSS as percentage basis`,
        );
      }
    }

    const normalized: NormalizedComponent = {
      code,
      name,
      category: component.category,
      calculationType: component.calculationType,
      percentageBasis: component.percentageBasis,
      fractionValue,
      configuredValue: String(component.value).trim(),
    };

    if (code === "BASIC") {
      if (
        normalized.category !== "EARNING" ||
        normalized.calculationType !== "FIXED" ||
        compareFractions(normalized.fractionValue, ZERO) <= 0
      ) {
        throw new SalaryCalculationError(
          "INVALID_BASIC_COMPONENT",
          "BASIC must be a strictly positive fixed earning component",
        );
      }
      basic = normalized;
    }

    if (normalized.category === "EARNING") {
      earnings.push(normalized);
    } else {
      deductionsAndEmployer.push(normalized);
    }
  }

  if (!basic) {
    throw new SalaryCalculationError("BASIC_COMPONENT_REQUIRED", "BASIC salary component is required");
  }

  return { basic, earnings, deductionsAndEmployer };
}

function calculateComponent(
  component: NormalizedComponent,
  baseFraction: DecimalFraction,
  precision: number,
): { calculated: CalculatedSalaryComponent; units: bigint } {
  const rawAmount =
    component.calculationType === "FIXED"
      ? component.fractionValue
      : percentageOf(baseFraction, component.fractionValue);
  const units = roundHalfUpToUnits(rawAmount, precision);
  const baseUnits =
    component.calculationType === "FIXED"
      ? units
      : roundHalfUpToUnits(baseFraction, precision);

  return {
    units,
    calculated: {
      code: component.code,
      name: component.name,
      category: component.category,
      calculationType: component.calculationType,
      percentageBasis: component.percentageBasis,
      configuredValue: component.configuredValue,
      baseAmount: formatScaledUnits(baseUnits, precision),
      calculatedAmount: formatScaledUnits(units, precision),
    },
  };
}

export function calculateMonthlySalary(input: SalaryCalculationInput): SalaryCalculationResult {
  const currencyCode = input.currencyCode.trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(currencyCode)) {
    throw new SalaryCalculationError("INVALID_CALCULATION_INPUT", "Currency code must be a 3-letter ISO code");
  }
  const currencyPrecision = input.currencyPrecision ?? 2;
  if (!Number.isInteger(currencyPrecision) || currencyPrecision < 0 || currencyPrecision > 4) {
    throw new SalaryCalculationError(
      "INVALID_CALCULATION_INPUT",
      "Currency precision must be an integer between 0 and 4",
    );
  }

  const { basic, earnings, deductionsAndEmployer } = normalizeAndValidateComponents(input.components);
  const calculatedComponents: CalculatedSalaryComponent[] = [];

  let grossUnits = 0n;
  for (const earning of earnings) {
    const base = earning.calculationType === "FIXED" ? earning.fractionValue : basic.fractionValue;
    const { calculated, units } = calculateComponent(earning, base, currencyPrecision);
    calculatedComponents.push(calculated);
    grossUnits += units;
  }

  const grossFraction = unitsToFraction(grossUnits, currencyPrecision);
  let deductionsUnits = 0n;
  let employerContributionsUnits = 0n;

  for (const component of deductionsAndEmployer) {
    const base =
      component.calculationType === "FIXED"
        ? component.fractionValue
        : component.percentageBasis === "GROSS"
          ? grossFraction
          : basic.fractionValue;
    const { calculated, units } = calculateComponent(component, base, currencyPrecision);
    calculatedComponents.push(calculated);
    if (component.category === "DEDUCTION") {
      deductionsUnits += units;
    } else {
      employerContributionsUnits += units;
    }
  }

  if (deductionsUnits > grossUnits) {
    throw new SalaryCalculationError("DEDUCTIONS_EXCEED_GROSS", "Total deductions cannot exceed gross salary");
  }

  const netUnits = grossUnits - deductionsUnits;
  const ctcUnits = grossUnits + employerContributionsUnits;

  return {
    currencyCode,
    currencyPrecision,
    components: calculatedComponents,
    totals: {
      gross: formatScaledUnits(grossUnits, currencyPrecision),
      deductions: formatScaledUnits(deductionsUnits, currencyPrecision),
      net: formatScaledUnits(netUnits, currencyPrecision),
      employerContributions: formatScaledUnits(employerContributionsUnits, currencyPrecision),
      ctc: formatScaledUnits(ctcUnits, currencyPrecision),
    },
  };
}
