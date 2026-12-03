import type { SalaryComponentErrorCode } from "./salary-component.types.js";

export class SalaryComponentError extends Error {
  constructor(
    readonly code: SalaryComponentErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "SalaryComponentError";
  }
}
