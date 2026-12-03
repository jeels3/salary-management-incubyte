import type { SalaryStructureErrorCode } from "./salary-structure.types.js";

export class SalaryStructureError extends Error {
  constructor(
    readonly code: SalaryStructureErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "SalaryStructureError";
  }
}
