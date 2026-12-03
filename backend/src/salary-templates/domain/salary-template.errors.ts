import type { SalaryTemplateErrorCode } from "./salary-template.types.js";

export class SalaryTemplateError extends Error {
  constructor(
    readonly code: SalaryTemplateErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "SalaryTemplateError";
  }
}
