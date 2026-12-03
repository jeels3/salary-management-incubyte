export interface DecimalFraction {
  numerator: bigint;
  denominator: bigint;
}

const DECIMAL_PATTERN = /^([+-])?(?:(\d+)(?:\.(\d*))?|\.(\d+))$/;

export function parseDecimalFraction(input: string | number): DecimalFraction {
  const raw = typeof input === "number" ? (Number.isFinite(input) ? String(input) : "") : input.trim();
  const match = DECIMAL_PATTERN.exec(raw);
  if (!match) {
    throw new Error(`Invalid decimal value: ${String(input)}`);
  }
  const sign = match[1] === "-" ? -1n : 1n;
  const wholePart = match[2] ?? "0";
  const fracPart = match[3] ?? match[4] ?? "";
  const combinedDigits = `${wholePart}${fracPart}`;
  const numerator = sign * BigInt(combinedDigits);
  const denominator = 10n ** BigInt(fracPart.length);
  return { numerator, denominator };
}

export function compareFractions(left: DecimalFraction, right: DecimalFraction): -1 | 0 | 1 {
  const a = left.numerator * right.denominator;
  const b = right.numerator * left.denominator;
  if (a < b) {
    return -1;
  }
  if (a > b) {
    return 1;
  }
  return 0;
}

export function multiplyFractions(left: DecimalFraction, right: DecimalFraction): DecimalFraction {
  return {
    numerator: left.numerator * right.numerator,
    denominator: left.denominator * right.denominator,
  };
}

export function percentageOf(base: DecimalFraction, percentage: DecimalFraction): DecimalFraction {
  return {
    numerator: base.numerator * percentage.numerator,
    denominator: base.denominator * percentage.denominator * 100n,
  };
}

export function roundHalfUpToUnits(fraction: DecimalFraction, precision: number): bigint {
  if (!Number.isInteger(precision) || precision < 0 || precision > 4) {
    throw new Error(`Currency precision must be an integer between 0 and 4: ${precision}`);
  }
  const scale = 10n ** BigInt(precision);
  const sign = fraction.numerator < 0n ? -1n : 1n;
  const absNumerator = fraction.numerator < 0n ? -fraction.numerator : fraction.numerator;
  const scaled = absNumerator * scale;
  const quotient = scaled / fraction.denominator;
  const remainder = scaled % fraction.denominator;
  const roundedAbs = remainder * 2n >= fraction.denominator ? quotient + 1n : quotient;
  return sign * roundedAbs;
}

export function unitsToFraction(units: bigint, precision: number): DecimalFraction {
  return {
    numerator: units,
    denominator: 10n ** BigInt(precision),
  };
}

export function formatScaledUnits(units: bigint, precision: number): string {
  if (!Number.isInteger(precision) || precision < 0 || precision > 4) {
    throw new Error(`Currency precision must be an integer between 0 and 4: ${precision}`);
  }
  const sign = units < 0n ? "-" : "";
  const absUnits = units < 0n ? -units : units;
  if (precision === 0) {
    return `${sign}${absUnits.toString()}`;
  }
  const digits = absUnits.toString().padStart(precision + 1, "0");
  const splitIndex = digits.length - precision;
  return `${sign}${digits.slice(0, splitIndex)}.${digits.slice(splitIndex)}`;
}
