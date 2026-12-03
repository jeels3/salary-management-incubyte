import { compareFractions, parseDecimalFraction } from "../../salary-calculation/domain/decimal.js";
import { SalaryComponentError } from "./salary-component.errors.js";
import type {
  CalculationType,
  ComponentCategory,
  CreateSalaryComponentInput,
  NormalizedSalaryComponentData,
  PercentageBasis,
  SalaryComponent,
  UpdateSalaryComponentInput,
} from "./salary-component.types.js";

const ZERO = { numerator: 0n, denominator: 1n };
const VALID_CATEGORIES: ReadonlySet<ComponentCategory> = new Set([
  "EARNING",
  "DEDUCTION",
  "EMPLOYER_CONTRIBUTION",
]);
const VALID_CALCULATION_TYPES: ReadonlySet<CalculationType> = new Set(["FIXED", "PERCENTAGE"]);

function normalizeRequiredText(value: string, fieldName: string, maxLength: number): string {
  const normalized = value.trim();
  if (normalized === "" || normalized.length > maxLength) {
    throw new SalaryComponentError("INVALID_COMPONENT_DATA", `${fieldName} is invalid`);
  }
  return normalized;
}

function normalizeDescription(description: string | null | undefined): string | null {
  if (description === undefined || description === null) {
    return null;
  }
  const trimmed = description.trim();
  return trimmed === "" ? null : trimmed;
}

function parseNonNegativeDecimalString(value: string | number): { raw: string; isZero: boolean } {
  let fraction;
  try {
    fraction = parseDecimalFraction(value);
  } catch {
    throw new SalaryComponentError("INVALID_COMPONENT_DATA", "defaultValue must be a valid decimal number");
  }
  const cmp = compareFractions(fraction, ZERO);
  if (cmp < 0) {
    throw new SalaryComponentError("INVALID_COMPONENT_DATA", "defaultValue cannot be negative");
  }
  const raw = typeof value === "number" ? String(value) : value.trim();
  return { raw, isZero: cmp === 0 };
}

export function validateComponentState(input: CreateSalaryComponentInput): NormalizedSalaryComponentData {
  const code = normalizeRequiredText(input.code, "code", 64).toUpperCase();
  const name = normalizeRequiredText(input.name, "name", 120);
  const description = normalizeDescription(input.description);

  if (!VALID_CATEGORIES.has(input.category)) {
    throw new SalaryComponentError("INVALID_COMPONENT_DATA", "category is invalid");
  }
  if (!VALID_CALCULATION_TYPES.has(input.calculationType)) {
    throw new SalaryComponentError("INVALID_COMPONENT_DATA", "calculationType is invalid");
  }

  const parsedValue = parseNonNegativeDecimalString(input.defaultValue);
  const isProratable = input.isProratable ?? true;
  const isActive = input.isActive ?? true;

  let percentageBasis: PercentageBasis | null = input.percentageBasis ?? null;
  let defaultCurrencyCode: string | null = input.defaultCurrencyCode
    ? input.defaultCurrencyCode.trim().toUpperCase()
    : null;

  if (input.calculationType === "FIXED") {
    if (percentageBasis !== null) {
      throw new SalaryComponentError(
        "INVALID_PERCENTAGE_BASIS",
        "Fixed components cannot specify a percentage basis",
      );
    }
    if (!defaultCurrencyCode || !/^[A-Z]{3}$/.test(defaultCurrencyCode)) {
      throw new SalaryComponentError(
        "UNSUPPORTED_CURRENCY",
        "Fixed components require a valid 3-letter currency code",
      );
    }
    percentageBasis = null;
  } else {
    if (defaultCurrencyCode !== null) {
      throw new SalaryComponentError(
        "INVALID_COMPONENT_DATA",
        "Percentage components must not specify a default currency",
      );
    }
    if (percentageBasis !== "BASIC" && percentageBasis !== "GROSS") {
      throw new SalaryComponentError(
        "INVALID_PERCENTAGE_BASIS",
        "Percentage components require BASIC or GROSS basis",
      );
    }
    if (input.category === "EARNING" && percentageBasis === "GROSS") {
      throw new SalaryComponentError(
        "INVALID_PERCENTAGE_BASIS",
        "Percentage earnings can use BASIC basis only",
      );
    }
    defaultCurrencyCode = null;
  }

  if (code === "BASIC") {
    if (
      input.category !== "EARNING" ||
      input.calculationType !== "FIXED" ||
      parsedValue.isZero ||
      !isActive
    ) {
      throw new SalaryComponentError(
        "INVALID_BASIC_COMPONENT",
        "BASIC must be an active, strictly positive fixed earning",
      );
    }
  }

  return {
    code,
    name,
    description,
    category: input.category,
    calculationType: input.calculationType,
    percentageBasis,
    defaultValue: parsedValue.raw,
    defaultCurrencyCode,
    isProratable,
    isActive,
  };
}

export function mergeAndValidateComponentUpdate(
  existing: SalaryComponent,
  patch: UpdateSalaryComponentInput,
): NormalizedSalaryComponentData {
  if (Object.keys(patch).length === 0) {
    throw new SalaryComponentError("INVALID_COMPONENT_DATA", "At least one field must be provided for update");
  }
  const nextCode = patch.code !== undefined ? patch.code.trim().toUpperCase() : existing.code;
  if (existing.code === "BASIC" && nextCode !== "BASIC") {
    throw new SalaryComponentError("INVALID_BASIC_COMPONENT", "BASIC component code cannot be changed");
  }

  const nextCalculationType = patch.calculationType ?? existing.calculationType;
  const nextPercentageBasis =
    patch.percentageBasis !== undefined
      ? patch.percentageBasis
      : nextCalculationType === "FIXED"
        ? null
        : existing.percentageBasis;
  const nextCurrencyCode =
    patch.defaultCurrencyCode !== undefined
      ? patch.defaultCurrencyCode
      : nextCalculationType === "PERCENTAGE"
        ? null
        : existing.defaultCurrencyCode;

  return validateComponentState({
    code: patch.code ?? existing.code,
    name: patch.name ?? existing.name,
    description: patch.description !== undefined ? patch.description : existing.description,
    category: patch.category ?? existing.category,
    calculationType: nextCalculationType,
    percentageBasis: nextPercentageBasis,
    defaultValue: patch.defaultValue ?? existing.defaultValue,
    defaultCurrencyCode: nextCurrencyCode,
    isProratable: patch.isProratable ?? existing.isProratable,
    isActive: patch.isActive ?? existing.isActive,
  });
}
