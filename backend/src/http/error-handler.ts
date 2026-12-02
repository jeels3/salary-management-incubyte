import type { FastifyError, FastifyReply, FastifyRequest } from "fastify";
import { ZodError } from "zod";
import { LoginError } from "../auth/services/login.service.js";
import { RegistrationError } from "../auth/services/register.service.js";
import { SessionError } from "../auth/services/session.service.js";
import { EmployeeError } from "../employees/domain/employee.errors.js";
import { SalaryComponentError } from "../salary-components/domain/salary-component.errors.js";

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
  if (error instanceof ZodError || (error.statusCode && error.statusCode >= 400 && error.statusCode < 500)) {
    const status = error instanceof ZodError ? 400 : error.statusCode ?? 400;
    return reply.status(status).send({ error: { code: "INVALID_REQUEST", message: "Invalid request" } });
  }
  return reply.status(500).send({ error: { code: "INTERNAL_ERROR", message: "An unexpected error occurred" } });
}
