import type { PayrollErrorCode } from "./payroll.types.js";

export class PayrollError extends Error {
  constructor(
    readonly code: PayrollErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "PayrollError";
  }
}
