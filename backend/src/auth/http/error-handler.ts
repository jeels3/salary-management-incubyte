import type { FastifyError, FastifyReply, FastifyRequest } from "fastify";
import { ZodError } from "zod";
import { RegistrationError } from "../services/register.service.js";
import { LoginError } from "../services/login.service.js";
import { SessionError } from "../services/session.service.js";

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
  if (error instanceof ZodError || (error.statusCode && error.statusCode >= 400 && error.statusCode < 500)) {
    const status = error instanceof ZodError ? 400 : error.statusCode ?? 400;
    return reply.status(status).send({ error: { code: "INVALID_REQUEST", message: "Invalid request" } });
  }
  return reply.status(500).send({ error: { code: "INTERNAL_ERROR", message: "An unexpected error occurred" } });
}
