import "dotenv/config";
import type { ConnectionOptions } from "bullmq";
import { z } from "zod";
import { createAnalyticsService } from "./analytics/analytics.js";
import { buildApp } from "./app.js";
import { createAuthenticationServices, type JwtConfig } from "./auth/authentication.js";
import { createDatabase } from "./db.js";
import { createEmployeeService } from "./employees/employees.js";
import { createFxService } from "./fx/fx.js";
import { BullmqPayrollQueue } from "./payroll/infrastructure/bullmq-payroll.queue.js";
import { createPayrollWorker } from "./payroll/infrastructure/bullmq-payroll.worker.js";
import { createRedisConnection } from "./payroll/infrastructure/redis.js";
import { createPayrollService } from "./payroll/payroll.js";
import { createSalaryComponentService } from "./salary-components/salary-components.js";
import { createSalaryStructureService } from "./salary-structures/salary-structures.js";
import { createSalaryTemplateService } from "./salary-templates/salary-templates.js";
import { seedIfEmpty } from "./seed/seed-database.js";

const envSchema = z.object({
  DATABASE_URL: z.string().min(1),
  REDIS_URL: z.string().min(1).default("redis://127.0.0.1:6379"),
  PAYROLL_WORKER_CONCURRENCY: z.coerce.number().int().min(1).max(32).default(4),
  PAYROLL_BATCH_SIZE: z.coerce.number().int().min(50).max(1000).default(400),
  EMBEDDED_PAYROLL_WORKER: z.enum(["true", "false"]).default("true"),
  HOST: z.string().trim().min(1).default("127.0.0.1"),
  PORT: z.coerce.number().int().positive().default(3000),
  NODE_ENV: z.string().optional(),
  AUTO_SEED: z.enum(["true", "false"]).default("true"),
  JWT_ISSUER: z.string().trim().min(1).default("acme-salary-api"),
  JWT_AUDIENCE: z.string().trim().min(1).default("acme-salary-web"),
  JWT_KEY_ID: z.string().trim().min(1).default("acme-ed25519-1"),
  JWT_PRIVATE_KEY: z.string().trim().min(1).optional(),
  JWT_PUBLIC_KEY: z.string().trim().min(1).optional(),
});

function resolveJwtConfig(env: z.infer<typeof envSchema>): JwtConfig | undefined {
  if (env.JWT_PRIVATE_KEY && env.JWT_PUBLIC_KEY) {
    return {
      privateKeyPem: env.JWT_PRIVATE_KEY,
      publicKeyPem: env.JWT_PUBLIC_KEY,
      keyId: env.JWT_KEY_ID,
      issuer: env.JWT_ISSUER,
      audience: env.JWT_AUDIENCE,
    };
  }
  if (env.JWT_PRIVATE_KEY || env.JWT_PUBLIC_KEY) {
    throw new Error("Both JWT_PRIVATE_KEY and JWT_PUBLIC_KEY must be provided");
  }
  if (env.NODE_ENV === "production") {
    throw new Error("JWT_PRIVATE_KEY and JWT_PUBLIC_KEY are required in production");
  }
  return undefined;
}

const env = envSchema.parse(process.env);
const jwtConfig = resolveJwtConfig(env);
const database = createDatabase(env.DATABASE_URL);
const queueRedis = createRedisConnection(env.REDIS_URL);
const queue = new BullmqPayrollQueue(queueRedis as unknown as ConnectionOptions);
const payroll = createPayrollService(database, { queue, batchSize: env.PAYROLL_BATCH_SIZE });
const workerRedis = env.EMBEDDED_PAYROLL_WORKER === "true"
  ? createRedisConnection(env.REDIS_URL)
  : null;
const worker = workerRedis
  ? createPayrollWorker({
      connection: workerRedis as unknown as ConnectionOptions,
      payrollService: payroll,
      concurrency: env.PAYROLL_WORKER_CONCURRENCY,
    })
  : null;
if (worker) {
  worker.on("error", (error) => {
    console.error("Payroll worker error:", error.message);
  });
}

const app = buildApp({
  authentication: createAuthenticationServices(database, undefined, jwtConfig),
  employees: createEmployeeService(database),
  salaryComponents: createSalaryComponentService(database),
  salaryTemplates: createSalaryTemplateService(database),
  salaryStructures: createSalaryStructureService(database),
  fx: createFxService(database),
  payroll,
  analytics: createAnalyticsService(database),
});
app.addHook("onClose", async () => {
  if (worker) { await worker.close(); }
  await queue.close();
  if (workerRedis) { await workerRedis.quit(); }
  await queueRedis.quit();
  await database.$disconnect();
});
process.once("SIGINT", () => { void app.close(); });
process.once("SIGTERM", () => { void app.close(); });

function sanitizeStartupError(error: unknown): string {
  const raw = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
  return raw.replace(/(?:postgres(?:ql)?|rediss?):\/\/[^\s]+/gi, "[REDACTED_CONNECTION_URL]");
}

try {
  if (env.AUTO_SEED === "true") {
    const seedResult = await seedIfEmpty(database);
    if (seedResult.seeded) {
      console.log(
        `Auto-seeded ${seedResult.employeeCount} employees and ${seedResult.payrollRecordCount} payroll records`,
      );
    }
  }
  await app.listen({ host: env.HOST, port: env.PORT });
} catch (error) {
  console.error("Server startup failed:", sanitizeStartupError(error));
  await app.close();
  process.exitCode = 1;
}
