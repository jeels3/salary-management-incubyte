import "dotenv/config";
import type { ConnectionOptions } from "bullmq";
import { z } from "zod";
import { createDatabase } from "./db.js";
import { BullmqPayrollQueue } from "./payroll/infrastructure/bullmq-payroll.queue.js";
import { createPayrollWorker } from "./payroll/infrastructure/bullmq-payroll.worker.js";
import { createRedisConnection } from "./payroll/infrastructure/redis.js";
import { createPayrollService } from "./payroll/payroll.js";

const envSchema = z.object({
  DATABASE_URL: z.string().min(1),
  REDIS_URL: z.string().min(1).default("redis://127.0.0.1:6379"),
  PAYROLL_WORKER_CONCURRENCY: z.coerce.number().int().min(1).max(32).default(4),
  PAYROLL_BATCH_SIZE: z.coerce.number().int().min(50).max(1000).default(400),
});

const env = envSchema.parse(process.env);
const database = createDatabase(env.DATABASE_URL);
const queueRedis = createRedisConnection(env.REDIS_URL);
const workerRedis = createRedisConnection(env.REDIS_URL);
const queue = new BullmqPayrollQueue(queueRedis as unknown as ConnectionOptions);
const payrollService = createPayrollService(database, { queue, batchSize: env.PAYROLL_BATCH_SIZE });

const worker = createPayrollWorker({
  connection: workerRedis as unknown as ConnectionOptions,
  payrollService,
  concurrency: env.PAYROLL_WORKER_CONCURRENCY,
});

worker.on("error", (error) => {
  console.error("Payroll worker error:", error.message);
});

async function shutdown() {
  await worker.close();
  await queue.close();
  await queueRedis.quit();
  await workerRedis.quit();
  await database.$disconnect();
}

process.once("SIGINT", () => { void shutdown(); });
process.once("SIGTERM", () => { void shutdown(); });
