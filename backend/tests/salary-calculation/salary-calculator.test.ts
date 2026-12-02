import { describe, expect, it } from "vitest";
import { SalaryCalculationError } from "../../src/salary-calculation/domain/salary-calculation.errors.js";
import { calculateMonthlySalary } from "../../src/salary-calculation/domain/salary-calculator.js";

describe("calculateMonthlySalary - core calculations (FR-05, PD-08)", () => {
  it("calculates Basic only with equal gross, net and CTC (AC-05.1)", () => {
    const result = calculateMonthlySalary({
      currencyCode: "INR",
      currencyPrecision: 2,
      components: [
        {
          code: "BASIC",
          name: "Basic Salary",
          category: "EARNING",
          calculationType: "FIXED",
          percentageBasis: null,
          value: "40000",
        },
      ],
    });

    expect(result.totals).toStrictEqual({
      gross: "40000.00",
      deductions: "0.00",
      net: "40000.00",
      employerContributions: "0.00",
      ctc: "40000.00",
    });
  });

  it("calculates Basic, percentage-of-Basic earnings, fixed allowances, deductions, and employer contributions (AC-05.2..AC-05.8)", () => {
    const result = calculateMonthlySalary({
      currencyCode: "INR",
      currencyPrecision: 2,
      components: [
        {
          code: "BASIC",
          name: "Basic Salary",
          category: "EARNING",
          calculationType: "FIXED",
          percentageBasis: null,
          value: "40000",
        },
        {
          code: "HRA",
          name: "House Rent Allowance",
          category: "EARNING",
          calculationType: "PERCENTAGE",
          percentageBasis: "BASIC",
          value: "20",
        },
        {
          code: "TRANSPORT",
          name: "Transport Allowance",
          category: "EARNING",
          calculationType: "FIXED",
          percentageBasis: null,
          value: "2000",
        },
        {
          code: "PF_BASIC",
          name: "Provident Fund (Basic)",
          category: "DEDUCTION",
          calculationType: "PERCENTAGE",
          percentageBasis: "BASIC",
          value: "12",
        },
        {
          code: "GRATUITY",
          name: "Employer Gratuity",
          category: "EMPLOYER_CONTRIBUTION",
          calculationType: "FIXED",
          percentageBasis: null,
          value: "1924",
        },
      ],
    });

    expect(result.components.find((c) => c.code === "HRA")?.calculatedAmount).toBe("8000.00");
    expect(result.components.find((c) => c.code === "PF_BASIC")?.calculatedAmount).toBe("4800.00");
    expect(result.totals).toStrictEqual({
      gross: "50000.00",
      deductions: "4800.00",
      net: "45200.00",
      employerContributions: "1924.00",
      ctc: "51924.00",
    });
  });

  it("calculates deductions and employer contributions based on Gross (AC-05.5, AC-05.7)", () => {
    const result = calculateMonthlySalary({
      currencyCode: "INR",
      currencyPrecision: 2,
      components: [
        {
          code: "BASIC",
          name: "Basic Salary",
          category: "EARNING",
          calculationType: "FIXED",
          percentageBasis: null,
          value: "40000",
        },
        {
          code: "HRA",
          name: "HRA",
          category: "EARNING",
          calculationType: "FIXED",
          percentageBasis: null,
          value: "10000",
        },
        {
          code: "PF_GROSS",
          name: "PF on Gross",
          category: "DEDUCTION",
          calculationType: "PERCENTAGE",
          percentageBasis: "GROSS",
          value: "12",
        },
        {
          code: "EMP_BENEFIT",
          name: "Employer Benefit",
          category: "EMPLOYER_CONTRIBUTION",
          calculationType: "PERCENTAGE",
          percentageBasis: "GROSS",
          value: "10",
        },
      ],
    });

    expect(result.components.find((c) => c.code === "PF_GROSS")?.calculatedAmount).toBe("6000.00");
    expect(result.components.find((c) => c.code === "EMP_BENEFIT")?.calculatedAmount).toBe("5000.00");
    expect(result.totals).toStrictEqual({
      gross: "50000.00",
      deductions: "6000.00",
      net: "44000.00",
      employerContributions: "5000.00",
      ctc: "55000.00",
    });
  });

  it("allows zero net when deductions equal gross (AC-05.10, BR-38)", () => {
    const result = calculateMonthlySalary({
      currencyCode: "USD",
      currencyPrecision: 2,
      components: [
        {
          code: "BASIC",
          name: "Basic Salary",
          category: "EARNING",
          calculationType: "FIXED",
          percentageBasis: null,
          value: "1000",
        },
        {
          code: "FULL_DEDUCTION",
          name: "Full Deduction",
          category: "DEDUCTION",
          calculationType: "PERCENTAGE",
          percentageBasis: "GROSS",
          value: "100",
        },
      ],
    });

    expect(result.totals.net).toBe("0.00");
  });

  it("rounds each component HALF_UP at currency precision before summing totals (AC-05.11, PD-08, BR-41)", () => {
    const result = calculateMonthlySalary({
      currencyCode: "USD",
      currencyPrecision: 2,
      components: [
        {
          code: "BASIC",
          name: "Basic Salary",
          category: "EARNING",
          calculationType: "FIXED",
          percentageBasis: null,
          value: "200.50",
        },
        {
          code: "MICRO_BONUS",
          name: "Micro Bonus",
          category: "EARNING",
          calculationType: "PERCENTAGE",
          percentageBasis: "BASIC",
          value: "1",
        },
        {
          code: "SECOND_MICRO_BONUS",
          name: "Second Micro Bonus",
          category: "EARNING",
          calculationType: "PERCENTAGE",
          percentageBasis: "BASIC",
          value: "1",
        },
      ],
    });

    expect(result.components.find((c) => c.code === "MICRO_BONUS")?.calculatedAmount).toBe("2.01");
    expect(result.components.find((c) => c.code === "SECOND_MICRO_BONUS")?.calculatedAmount).toBe("2.01");
    expect(result.totals.gross).toBe("204.52");
  });

  it("allows percentages above 100% and zero-valued optional components (PD-11, BR-11, BR-12, AC-02.8)", () => {
    const result = calculateMonthlySalary({
      currencyCode: "USD",
      currencyPrecision: 2,
      components: [
        {
          code: "BASIC",
          name: "Basic Salary",
          category: "EARNING",
          calculationType: "FIXED",
          percentageBasis: null,
          value: "1000",
        },
        {
          code: "BONUS",
          name: "Optional Bonus",
          category: "EARNING",
          calculationType: "FIXED",
          percentageBasis: null,
          value: "0",
        },
        {
          code: "EMPLOYER_MATCH",
          name: "Employer Match",
          category: "EMPLOYER_CONTRIBUTION",
          calculationType: "PERCENTAGE",
          percentageBasis: "BASIC",
          value: "150",
        },
      ],
    });

    expect(result.totals).toStrictEqual({
      gross: "1000.00",
      deductions: "0.00",
      net: "1000.00",
      employerContributions: "1500.00",
      ctc: "2500.00",
    });
  });

  it("formats zero-decimal and three-decimal currencies accurately (BR-41, PD-08)", () => {
    const jpy = calculateMonthlySalary({
      currencyCode: "JPY",
      currencyPrecision: 0,
      components: [
        {
          code: "BASIC",
          name: "Basic",
          category: "EARNING",
          calculationType: "FIXED",
          percentageBasis: null,
          value: "301",
        },
        {
          code: "ALLOWANCE",
          name: "Allowance",
          category: "EARNING",
          calculationType: "PERCENTAGE",
          percentageBasis: "BASIC",
          value: "1.5",
        },
      ],
    });
    expect(jpy.components.find((c) => c.code === "ALLOWANCE")?.calculatedAmount).toBe("5");
    expect(jpy.totals.gross).toBe("306");

    const kwd = calculateMonthlySalary({
      currencyCode: "KWD",
      currencyPrecision: 3,
      components: [
        {
          code: "BASIC",
          name: "Basic",
          category: "EARNING",
          calculationType: "FIXED",
          percentageBasis: null,
          value: "1000.005",
        },
      ],
    });
    expect(kwd.totals.gross).toBe("1000.005");
  });

  it("rejects deductions exceeding gross, negative values, invalid basis, duplicate codes, and invalid Basic (AC-05.9, BR-11..16, BR-29, BR-37)", () => {
    expect(() =>
      calculateMonthlySalary({
        currencyCode: "USD",
        components: [
          {
            code: "BASIC",
            name: "Basic",
            category: "EARNING",
            calculationType: "FIXED",
            percentageBasis: null,
            value: "1000",
          },
          {
            code: "LOAN",
            name: "Loan Recovery",
            category: "DEDUCTION",
            calculationType: "FIXED",
            percentageBasis: null,
            value: "1000.01",
          },
        ],
      }),
    ).toThrowError(SalaryCalculationError);

    expect(() =>
      calculateMonthlySalary({
        currencyCode: "USD",
        components: [
          {
            code: "BASIC",
            name: "Basic",
            category: "EARNING",
            calculationType: "FIXED",
            percentageBasis: null,
            value: "1000",
          },
          {
            code: "LOAN",
            name: "Loan Recovery",
            category: "DEDUCTION",
            calculationType: "FIXED",
            percentageBasis: null,
            value: "1001",
          },
        ],
      }),
    ).toThrowError(/exceed gross/);

    expect(() =>
      calculateMonthlySalary({
        currencyCode: "USD",
        components: [
          {
            code: "BASIC",
            name: "Basic",
            category: "EARNING",
            calculationType: "FIXED",
            percentageBasis: null,
            value: "-100",
          },
        ],
      }),
    ).toThrowError(/negative/);

    expect(() =>
      calculateMonthlySalary({
        currencyCode: "USD",
        components: [
          {
            code: "BASIC",
            name: "Basic",
            category: "EARNING",
            calculationType: "FIXED",
            percentageBasis: null,
            value: "1000",
          },
          {
            code: "CIRCULAR",
            name: "Circular Earning",
            category: "EARNING",
            calculationType: "PERCENTAGE",
            percentageBasis: "GROSS",
            value: "10",
          },
        ],
      }),
    ).toThrowError(/GROSS/);

    expect(() =>
      calculateMonthlySalary({
        currencyCode: "USD",
        components: [
          {
            code: "BASIC",
            name: "Basic",
            category: "EARNING",
            calculationType: "FIXED",
            percentageBasis: null,
            value: "1000",
          },
          {
            code: "NO_BASIS",
            name: "No Basis",
            category: "DEDUCTION",
            calculationType: "PERCENTAGE",
            percentageBasis: null,
            value: "10",
          },
        ],
      }),
    ).toThrowError(/valid basis/);

    expect(() =>
      calculateMonthlySalary({
        currencyCode: "USD",
        components: [
          {
            code: "BASIC",
            name: "Basic",
            category: "EARNING",
            calculationType: "FIXED",
            percentageBasis: null,
            value: "0",
          },
        ],
      }),
    ).toThrowError(/strictly positive/);

    expect(() =>
      calculateMonthlySalary({
        currencyCode: "USD",
        components: [
          {
            code: "HRA",
            name: "HRA",
            category: "EARNING",
            calculationType: "FIXED",
            percentageBasis: null,
            value: "500",
          },
        ],
      }),
    ).toThrowError(/required/);

    expect(() =>
      calculateMonthlySalary({
        currencyCode: "USD",
        components: [
          {
            code: "BASIC",
            name: "Basic",
            category: "EARNING",
            calculationType: "FIXED",
            percentageBasis: null,
            value: "1000",
          },
          {
            code: "basic",
            name: "Duplicate Basic",
            category: "EARNING",
            calculationType: "FIXED",
            percentageBasis: null,
            value: "500",
          },
        ],
      }),
    ).toThrowError(/Duplicate/);
  });
});
