import type { FastifyError, FastifyReply, FastifyRequest } from "fastify";
import { ZodError } from "zod";
import { LoginError } from "../auth/services/login.service.js";
import { RegistrationError } from "../auth/services/register.service.js";
import { SessionError } from "../auth/services/session.service.js";
import { EmployeeError } from "../employees/domain/employee.errors.js";
import { AnalyticsError } from "../analytics/domain/analytics.errors.js";
import { FxError } from "../fx/domain/fx.errors.js";
import { PayrollError } from "../payroll/domain/payroll.errors.js";
import { SalaryCalculationError } from "../salary-calculation/domain/salary-calculation.errors.js";
import { SalaryComponentError } from "../salary-components/domain/salary-component.errors.js";
import { SalaryStructureError } from "../salary-structures/domain/salary-structure.errors.js";
import { SalaryTemplateError } from "../salary-templates/domain/salary-template.errors.js";

function mapEmployeeErrorStatus(error: EmployeeError): number {
  switch (error.code) {
    case "EMPLOYEE_NOT_FOUND":
      return 404;
    case "EMPLOYEE_CODE_ALREADY_EXISTS":
    case "EMPLOYEE_EMAIL_ALREADY_EXISTS":
    case "EMPLOYEE_ALREADY_INACTIVE":
    case "EMPLOYEE_ALREADY_ACTIVE":
      return 409;
    case "INVALID_EMPLOYEE_DATA":
    case "INVALID_LAST_WORKING_DATE":
    case "INVALID_REACTIVATION_DATE":
      return 400;
  }
}

function mapSalaryComponentErrorStatus(error: SalaryComponentError): number {
  switch (error.code) {
    case "COMPONENT_NOT_FOUND":
      return 404;
    case "COMPONENT_CODE_ALREADY_EXISTS":
      return 409;
    case "INVALID_COMPONENT_DATA":
    case "INVALID_PERCENTAGE_BASIS":
    case "INVALID_BASIC_COMPONENT":
    case "UNSUPPORTED_CURRENCY":
      return 400;
  }
}

function mapSalaryTemplateErrorStatus(error: SalaryTemplateError): number {
  switch (error.code) {
    case "TEMPLATE_NOT_FOUND":
      return 404;
    case "TEMPLATE_NAME_ALREADY_EXISTS":
      return 409;
    case "INVALID_TEMPLATE_DATA":
    case "UNSUPPORTED_CURRENCY":
    case "COMPONENT_NOT_FOUND":
    case "INACTIVE_COMPONENT_NOT_ALLOWED":
    case "DUPLICATE_TEMPLATE_COMPONENT":
    case "BASIC_COMPONENT_REQUIRED":
    case "INVALID_BASIC_COMPONENT":
    case "FIXED_COMPONENT_CURRENCY_MISMATCH":
      return 400;
  }
}

function mapSalaryStructureErrorStatus(error: SalaryStructureError): number {
  switch (error.code) {
    case "EMPLOYEE_NOT_FOUND":
    case "TEMPLATE_NOT_FOUND":
    case "COMPONENT_NOT_FOUND":
    case "STRUCTURE_NOT_FOUND":
      return 404;
    case "EMPLOYEE_INACTIVE":
    case "OVERLAPPING_REVISION":
    case "FINALIZED_PERIOD_CONFLICT":
    case "STRUCTURE_ALREADY_INVALIDATED":
      return 409;
    case "INVALID_STRUCTURE_DATA":
    case "INACTIVE_TEMPLATE_NOT_ALLOWED":
    case "TEMPLATE_CURRENCY_MISMATCH":
    case "SALARY_CURRENCY_MISMATCH":
    case "UNSUPPORTED_CURRENCY":
    case "INACTIVE_COMPONENT_NOT_ALLOWED":
    case "DUPLICATE_STRUCTURE_COMPONENT":
    case "BASIC_COMPONENT_REQUIRED":
    case "INVALID_BASIC_COMPONENT":
    case "FIXED_COMPONENT_CURRENCY_MISMATCH":
    case "INVALID_EFFECTIVE_DATE":
      return 400;
  }
}

function mapFxErrorStatus(error: FxError): number {
  switch (error.code) {
    case "CURRENCY_NOT_FOUND":
      return 404;
    case "CURRENCY_ALREADY_EXISTS":
    case "FX_RATE_ALREADY_EXISTS":
      return 409;
    case "INVALID_FX_DATA":
    case "INVALID_FX_RATE":
    case "INVALID_EFFECTIVE_DATE":
    case "UNSUPPORTED_CURRENCY":
    case "USD_RATE_IS_FIXED":
      return 400;
  }
}

function mapPayrollErrorStatus(error: PayrollError): number {
  switch (error.code) {
    case "PAYROLL_NOT_FOUND":
    case "PAYROLL_RUN_NOT_FOUND":
    case "SALARY_SLIP_NOT_FOUND":
    case "UNPAID_LEAVE_NOT_FOUND":
    case "EMPLOYEE_NOT_FOUND":
      return 404;
    case "PAYROLL_ALREADY_FINALIZED":
    case "PAYROLL_RUN_IN_PROGRESS":
    case "PAYROLL_NOT_FINALIZED":
    case "NO_ACTIVE_SALARY_STRUCTURE":
      return 409;
    case "PAYROLL_QUEUE_UNAVAILABLE":
      return 503;
    case "INVALID_PAYROLL_PERIOD":
    case "INVALID_PAYDAY":
    case "EMPLOYEE_NOT_ELIGIBLE":
    case "INVALID_CALCULATION":
    case "INVALID_UNPAID_LEAVE_DAYS":
    case "DEDUCTIONS_EXCEED_GROSS":
      return 400;
  }
}

export function handleApplicationError(error: FastifyError, _request: FastifyRequest, reply: FastifyReply) {
  if (error instanceof SessionError || error instanceof LoginError) {
    return reply.status(401).send({ error: { code: error.code, message: error.message } });
  }
  if (error instanceof RegistrationError) {
    const status = error.code === "EMAIL_ALREADY_REGISTERED" ? 409 : 400;
    const message = error.code === "PASSWORD_POLICY_VIOLATION"
      ? "Password requires at least eight characters with uppercase, lowercase, a number and a symbol"
      : "Registration could not be completed with these credentials";
    return reply.status(status).send({ error: { code: error.code, message } });
  }
  if (error instanceof EmployeeError) {
    return reply.status(mapEmployeeErrorStatus(error)).send({
      error: { code: error.code, message: error.message },
    });
  }
  if (error instanceof SalaryComponentError) {
    return reply.status(mapSalaryComponentErrorStatus(error)).send({
      error: { code: error.code, message: error.message },
    });
  }
  if (error instanceof SalaryTemplateError) {
    return reply.status(mapSalaryTemplateErrorStatus(error)).send({
      error: { code: error.code, message: error.message },
    });
  }
  if (error instanceof SalaryStructureError) {
    return reply.status(mapSalaryStructureErrorStatus(error)).send({
      error: { code: error.code, message: error.message },
    });
  }
  if (error instanceof FxError) {
    return reply.status(mapFxErrorStatus(error)).send({
      error: { code: error.code, message: error.message },
    });
  }
  if (error instanceof PayrollError) {
    return reply.status(mapPayrollErrorStatus(error)).send({
      error: { code: error.code, message: error.message },
    });
  }
  if (error instanceof AnalyticsError) {
    return reply.status(400).send({
      error: { code: error.code, message: error.message },
    });
  }
  if (error instanceof SalaryCalculationError) {
    return reply.status(400).send({
      error: { code: error.code, message: error.message },
    });
  }
  if (error instanceof ZodError || (error.statusCode && error.statusCode >= 400 && error.statusCode < 500)) {
    const status = error instanceof ZodError ? 400 : error.statusCode ?? 400;
    return reply.status(status).send({ error: { code: "INVALID_REQUEST", message: "Invalid request" } });
  }
  const detail = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
  console.error(
    "Unhandled application error:",
    detail.replace(/(?:postgres(?:ql)?|rediss?):\/\/[^\s]+/gi, "[REDACTED_CONNECTION_URL]"),
  );
  return reply.status(500).send({ error: { code: "INTERNAL_ERROR", message: "An unexpected error occurred" } });
}
