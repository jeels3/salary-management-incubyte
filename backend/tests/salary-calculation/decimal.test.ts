import { describe, expect, it } from "vitest";
import {
  formatScaledUnits,
  parseDecimalFraction,
  percentageOf,
  roundHalfUpToUnits,
} from "../../src/salary-calculation/domain/decimal.js";

describe("decimal-safe arithmetic (BR-41, PD-08, AC-05.11)", () => {
  it("preserves exact intermediate precision and rounds HALF_UP at currency precision", () => {
    const base = parseDecimalFraction("200.50");
    const rate = parseDecimalFraction("1");
    const onePercent = percentageOf(base, rate);
    const roundedUnits = roundHalfUpToUnits(onePercent, 2);
    expect(formatScaledUnits(roundedUnits, 2)).toBe("2.01");

    const halfDownUnits = roundHalfUpToUnits(parseDecimalFraction("2.0049"), 2);
    expect(formatScaledUnits(halfDownUnits, 2)).toBe("2.00");

    const zeroPrecisionUnits = roundHalfUpToUnits(parseDecimalFraction("150.5"), 0);
    expect(formatScaledUnits(zeroPrecisionUnits, 0)).toBe("151");
  });

  it("avoids binary floating-point drift on 0.1 + 0.2", () => {
    const a = roundHalfUpToUnits(parseDecimalFraction("0.1"), 2);
    const b = roundHalfUpToUnits(parseDecimalFraction("0.2"), 2);
    expect(formatScaledUnits(a + b, 2)).toBe("0.30");
  });
});
