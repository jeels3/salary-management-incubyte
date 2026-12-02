import { describe, expect, it } from "vitest";
import { convertLocalToUsd, selectApplicableFxRate } from "../../src/fx/domain/fx-converter.js";

describe("FX rate selection and USD conversion (FR-07, PD-07, AC-07.1..07.6)", () => {
  it("converts 85000 INR at 85 INR/USD to 1000.00 USD (AC-07.1)", () => {
    const result = convertLocalToUsd({
      currencyCode: "INR",
      amount: "85000",
      asOfDate: "2026-01-31",
      rates: [
        {
          id: "fx-1",
          currencyCode: "INR",
          ratePerUsd: "85",
          effectiveDate: "2026-01-15",
          createdAt: "2026-01-15T00:00:00.000Z",
        },
      ],
    });

    expect(result).toStrictEqual({
      conversionAvailable: true,
      fxRateId: "fx-1",
      appliedFxRate: "85",
      effectiveDate: "2026-01-15",
      usdAmount: "1000.00",
    });
  });

  it("performs identity conversion for USD even with no configured FX rows (AC-07.5)", () => {
    const result = convertLocalToUsd({
      currencyCode: "USD",
      amount: "2500.5",
      asOfDate: "2026-01-31",
      rates: [],
    });

    expect(result).toStrictEqual({
      conversionAvailable: true,
      fxRateId: null,
      appliedFxRate: "1",
      effectiveDate: "2026-01-31",
      usdAmount: "2500.50",
    });
  });

  it("selects the latest rate effective on or before period end (AC-07.6, BR-59)", () => {
    const rates = [
      {
        id: "fx-jan15",
        currencyCode: "INR",
        ratePerUsd: "84",
        effectiveDate: "2026-01-15",
        createdAt: "2026-01-15T00:00:00.000Z",
      },
      {
        id: "fx-jan31",
        currencyCode: "INR",
        ratePerUsd: "85",
        effectiveDate: "2026-01-31",
        createdAt: "2026-01-31T00:00:00.000Z",
      },
      {
        id: "fx-feb01",
        currencyCode: "INR",
        ratePerUsd: "86",
        effectiveDate: "2026-02-01",
        createdAt: "2026-02-01T00:00:00.000Z",
      },
    ];

    const selected = selectApplicableFxRate("INR", "2026-01-31", rates);
    expect(selected?.id).toBe("fx-jan31");
    expect(selected?.ratePerUsd).toBe("85");
  });

  it("surfaces unavailable conversion without producing an incorrect USD total when no rate applies (AC-07.3, BR-60)", () => {
    const result = convertLocalToUsd({
      currencyCode: "INR",
      amount: "85000",
      asOfDate: "2026-01-10",
      rates: [
        {
          id: "fx-jan15",
          currencyCode: "INR",
          ratePerUsd: "85",
          effectiveDate: "2026-01-15",
          createdAt: "2026-01-15T00:00:00.000Z",
        },
      ],
    });

    expect(result).toStrictEqual({
      conversionAvailable: false,
      fxRateId: null,
      appliedFxRate: null,
      effectiveDate: null,
      usdAmount: null,
    });
  });

  it("rounds USD conversion HALF_UP at 2 decimal places using exact decimal division (PD-08)", () => {
    const result = convertLocalToUsd({
      currencyCode: "INR",
      amount: "100",
      asOfDate: "2026-01-31",
      rates: [
        {
          id: "fx-1",
          currencyCode: "INR",
          ratePerUsd: "3",
          effectiveDate: "2026-01-01",
          createdAt: "2026-01-01T00:00:00.000Z",
        },
      ],
    });
    expect(result.usdAmount).toBe("33.33");

    const halfUp = convertLocalToUsd({
      currencyCode: "EUR",
      amount: "4.01",
      asOfDate: "2026-01-31",
      rates: [
        {
          id: "fx-2",
          currencyCode: "EUR",
          ratePerUsd: "2",
          effectiveDate: "2026-01-01",
          createdAt: "2026-01-01T00:00:00.000Z",
        },
      ],
    });
    expect(halfUp.usdAmount).toBe("2.01");
  });
});
