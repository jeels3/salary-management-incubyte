import Fastify from "fastify";
import type { AnalyticsService } from "./analytics/application/analytics.service.js";
import { registerAnalyticsRoutes } from "./analytics/presentation/analytics.routes.js";
import { registerAuthenticationRoutes } from "./auth/http/auth.routes.js";
import type { AuthenticationServices } from "./auth/http/authentication.types.js";
import { readAccessCookie } from "./auth/http/session-cookie.js";
import { SessionError } from "./auth/services/session.service.js";
import type { EmployeeService } from "./employees/application/employee.service.js";
import { registerEmployeeRoutes } from "./employees/presentation/employee.routes.js";
import type { FxService } from "./fx/application/fx.service.js";
import { registerFxRoutes } from "./fx/presentation/fx.routes.js";
import { handleApplicationError } from "./http/error-handler.js";
import type { PayrollService } from "./payroll/application/payroll.service.js";
import { registerPayrollRoutes } from "./payroll/presentation/payroll.routes.js";
import type { SalaryComponentService } from "./salary-components/application/salary-component.service.js";
import { registerSalaryComponentRoutes } from "./salary-components/presentation/salary-component.routes.js";
import type { SalaryStructureService } from "./salary-structures/application/salary-structure.service.js";
import { registerSalaryStructureRoutes } from "./salary-structures/presentation/salary-structure.routes.js";
import type { SalaryTemplateService } from "./salary-templates/application/salary-template.service.js";
import { registerSalaryTemplateRoutes } from "./salary-templates/presentation/salary-template.routes.js";

export function buildApp(options: {
  authentication?: AuthenticationServices;
  employees?: EmployeeService;
  salaryComponents?: SalaryComponentService;
  salaryTemplates?: SalaryTemplateService;
  salaryStructures?: SalaryStructureService;
  fx?: FxService;
  payroll?: PayrollService;
  analytics?: AnalyticsService;
} = {}) {
  const app = Fastify();
  app.decorateRequest("hrAccount", null);
  app.decorateRequest("sessionId", null);
  app.decorateRequest("sessionToken", null);
  app.decorateRequest("sessionExpiresAt", null);
  app.setErrorHandler(handleApplicationError);
  app.setNotFoundHandler(async (_incoming, reply) => {
    return reply.status(404).send({ error: { code: "NOT_FOUND", message: "Route not found" } });
  });
  app.addHook("onRequest", async (incoming) => {
    if (incoming.routeOptions.config.public === true) {
      return;
    }
    const token = extractSessionToken(incoming.headers.authorization, incoming.headers.cookie);
    if (!token || !options.authentication) {
      throw new SessionError();
    }
    const session = await options.authentication.sessions.authenticate(token);
    incoming.hrAccount = session.account;
    incoming.sessionId = session.sessionId;
    incoming.sessionToken = token;
    incoming.sessionExpiresAt = session.expiresAt;
  });
  app.addHook("onSend", async (incoming, reply, payload) => {
    if (incoming.url.split("?")[0].startsWith("/auth/")) {
      reply.header("Cache-Control", "no-store");
    }
    return payload;
  });
  app.get("/health", { config: { public: true } }, async () => ({ status: "ok" }));
  if (options.authentication) {
    registerAuthenticationRoutes(app, options.authentication);
  }
  if (options.employees) {
    registerEmployeeRoutes(app, options.employees);
  }
  if (options.salaryComponents) {
    registerSalaryComponentRoutes(app, options.salaryComponents);
  }
  if (options.salaryTemplates) {
    registerSalaryTemplateRoutes(app, options.salaryTemplates);
  }
  if (options.salaryStructures) {
    registerSalaryStructureRoutes(app, options.salaryStructures);
  }
  if (options.fx) {
    registerFxRoutes(app, options.fx);
  }
  if (options.payroll) {
    registerPayrollRoutes(app, options.payroll);
  }
  if (options.analytics) {
    registerAnalyticsRoutes(app, options.analytics);
  }
  return app;
}

const JWT_PATTERN = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;
const MAX_JWT_LENGTH = 4096;

function extractSessionToken(authorizationHeader: string | undefined, cookieHeader: string | undefined): string | null {
  if (authorizationHeader !== undefined) {
    const bearer = /^Bearer (\S+)$/i.exec(authorizationHeader);
    if (!bearer) {
      return null;
    }
    const candidate = bearer[1];
    return candidate.length <= MAX_JWT_LENGTH && JWT_PATTERN.test(candidate) ? candidate : null;
  }
  const cookieToken = readAccessCookie(cookieHeader);
  if (cookieToken && cookieToken.length <= MAX_JWT_LENGTH && JWT_PATTERN.test(cookieToken)) {
    return cookieToken;
  }
  return null;
}
