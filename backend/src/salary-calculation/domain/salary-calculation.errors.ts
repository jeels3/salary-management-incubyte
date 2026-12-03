import type { SalaryCalculationErrorCode } from "./salary-calculation.types.js";

export class SalaryCalculationError extends Error {
  constructor(
    readonly code: SalaryCalculationErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "SalaryCalculationError";
  }
}
