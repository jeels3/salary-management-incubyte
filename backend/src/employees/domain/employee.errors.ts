import type { EmployeeErrorCode } from "./employee.types.js";

export class EmployeeError extends Error {
  constructor(
    readonly code: EmployeeErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "EmployeeError";
  }
}
