import "dotenv/config";
import { createAnalyticsService } from "./analytics/analytics.js";
import { buildApp } from "./app.js";
import { createAuthenticationServices } from "./auth/authentication.js";
import { createDatabase } from "./db.js";
import { createEmployeeService } from "./employees/employees.js";
import { createFxService } from "./fx/fx.js";
import { createPayrollService } from "./payroll/payroll.js";
import { createSalaryComponentService } from "./salary-components/salary-components.js";
import { createSalaryStructureService } from "./salary-structures/salary-structures.js";
import { createSalaryTemplateService } from "./salary-templates/salary-templates.js";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error("DATABASE_URL is required");
}
const database = createDatabase(connectionString);
const app = buildApp({
  authentication: createAuthenticationServices(database),
  employees: createEmployeeService(database),
  salaryComponents: createSalaryComponentService(database),
  salaryTemplates: createSalaryTemplateService(database),
  salaryStructures: createSalaryStructureService(database),
  fx: createFxService(database),
  payroll: createPayrollService(database),
  analytics: createAnalyticsService(database),
});
app.addHook("onClose", async () => { await database.$disconnect(); });
process.once("SIGINT", () => { void app.close(); });
process.once("SIGTERM", () => { void app.close(); });

try {
  await app.listen({ host: "127.0.0.1", port: Number(process.env.PORT ?? 3000) });
} catch {
  console.error("Server startup failed");
  await app.close();
  process.exitCode = 1;
}
