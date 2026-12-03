import { EmployeeError } from "./employee.errors.js";
import type { CreateEmployeeInput, Employee, EmploymentType, UpdateEmployeeInput } from "./employee.types.js";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/;
const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const VALID_EMPLOYMENT_TYPES: ReadonlySet<EmploymentType> = new Set([
  "FULL_TIME",
  "PART_TIME",
  "CONTRACT",
]);

export function normalizeRequiredText(value: string, fieldName: string, maxLength: number): string {
  const normalized = value.trim();
  if (normalized === "" || normalized.length > maxLength) {
    throw new EmployeeError("INVALID_EMPLOYEE_DATA", `${fieldName} is invalid`);
  }
  return normalized;
}

export function normalizeEmployeeCode(value: string): string {
  return normalizeRequiredText(value, "employeeCode", 32).toUpperCase();
}

export function normalizeEmployeeEmail(value: string): string {
  const email = normalizeRequiredText(value, "email", 255).toLowerCase();
  if (!EMAIL_PATTERN.test(email)) {
    throw new EmployeeError("INVALID_EMPLOYEE_DATA", "email must be a valid email address");
  }
  return email;
}

export function validateEmploymentType(value: EmploymentType): EmploymentType {
  if (!VALID_EMPLOYMENT_TYPES.has(value)) {
    throw new EmployeeError("INVALID_EMPLOYEE_DATA", "employmentType is invalid");
  }
  return value;
}

export function parseIsoCalendarDate(value: string, fieldName: string): string {
  const trimmed = value.trim();
  const match = ISO_DATE_PATTERN.exec(trimmed);
  if (!match) {
    throw new EmployeeError("INVALID_EMPLOYEE_DATA", `${fieldName} must be in YYYY-MM-DD format`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  if (
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() !== month - 1 ||
    parsed.getUTCDate() !== day
  ) {
    throw new EmployeeError("INVALID_EMPLOYEE_DATA", `${fieldName} is not a valid calendar date`);
  }
  return trimmed;
}

export function validateCreateEmployeeInput(input: CreateEmployeeInput): CreateEmployeeInput {
  return {
    employeeCode: normalizeEmployeeCode(input.employeeCode),
    email: normalizeEmployeeEmail(input.email),
    fullName: normalizeRequiredText(input.fullName, "fullName", 150),
    country: normalizeRequiredText(input.country, "country", 80),
    department: normalizeRequiredText(input.department, "department", 100),
    jobTitle: normalizeRequiredText(input.jobTitle, "jobTitle", 120),
    employmentType: validateEmploymentType(input.employmentType),
    joiningDate: parseIsoCalendarDate(input.joiningDate, "joiningDate"),
  };
}

export function validateUpdateEmployeeInput(input: UpdateEmployeeInput): UpdateEmployeeInput {
  const normalized: UpdateEmployeeInput = {};
  if (input.employeeCode !== undefined) {
    normalized.employeeCode = normalizeEmployeeCode(input.employeeCode);
  }
  if (input.email !== undefined) {
    normalized.email = normalizeEmployeeEmail(input.email);
  }
  if (input.fullName !== undefined) {
    normalized.fullName = normalizeRequiredText(input.fullName, "fullName", 150);
  }
  if (input.country !== undefined) {
    normalized.country = normalizeRequiredText(input.country, "country", 80);
  }
  if (input.department !== undefined) {
    normalized.department = normalizeRequiredText(input.department, "department", 100);
  }
  if (input.jobTitle !== undefined) {
    normalized.jobTitle = normalizeRequiredText(input.jobTitle, "jobTitle", 120);
  }
  if (input.employmentType !== undefined) {
    normalized.employmentType = validateEmploymentType(input.employmentType);
  }
  if (Object.keys(normalized).length === 0) {
    throw new EmployeeError("INVALID_EMPLOYEE_DATA", "At least one field must be provided for update");
  }
  return normalized;
}

export function assertCanDeactivate(employee: Employee, lastWorkingDate: string): string {
  if (employee.status === "INACTIVE") {
    throw new EmployeeError("EMPLOYEE_ALREADY_INACTIVE", "Employee is already inactive");
  }
  const openPeriod = employee.employmentPeriods.find((period) => period.endDate === null);
  if (!openPeriod) {
    throw new EmployeeError("EMPLOYEE_ALREADY_INACTIVE", "Employee has no active employment period");
  }
  if (lastWorkingDate < openPeriod.startDate) {
    throw new EmployeeError(
      "INVALID_LAST_WORKING_DATE",
      "Last working date cannot precede the active joining date",
    );
  }
  return openPeriod.id;
}

export function assertCanReactivate(employee: Employee, joiningDate: string): void {
  if (employee.status === "ACTIVE") {
    throw new EmployeeError("EMPLOYEE_ALREADY_ACTIVE", "Employee is already active");
  }
  const latestPeriod = employee.employmentPeriods[employee.employmentPeriods.length - 1];
  if (latestPeriod && (latestPeriod.endDate === null || joiningDate <= latestPeriod.endDate)) {
    throw new EmployeeError(
      "INVALID_REACTIVATION_DATE",
      "Reactivation joining date must be after the previous employment period end date",
    );
  }
}
