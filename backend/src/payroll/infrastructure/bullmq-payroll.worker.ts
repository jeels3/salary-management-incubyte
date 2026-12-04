import { Worker, type ConnectionOptions, type Job } from "bullmq";
import type { PayrollService } from "../application/payroll.service.js";
import type { PayrollBatchJobPayload, PayrollRunJobPayload } from "../domain/payroll-queue.js";
import {
  DEFAULT_PAYROLL_QUEUE_NAME,
  PLAN_PAYROLL_RUN_JOB,
  PROCESS_PAYROLL_BATCH_JOB,
} from "./bullmq-payroll.queue.js";

export function createPayrollWorker(options: {
  connection: ConnectionOptions;
  payrollService: PayrollService;
  queueName?: string;
  concurrency?: number;
}) {
  const worker = new Worker<PayrollRunJobPayload | PayrollBatchJobPayload>(
    options.queueName ?? DEFAULT_PAYROLL_QUEUE_NAME,
    async (job: Job<PayrollRunJobPayload | PayrollBatchJobPayload>) => {
      if (job.name === PLAN_PAYROLL_RUN_JOB) {
        await options.payrollService.planRunBatches((job.data as PayrollRunJobPayload).runId);
        return;
      }
      if (job.name === PROCESS_PAYROLL_BATCH_JOB) {
        await options.payrollService.processBatch(job.data as PayrollBatchJobPayload);
        return;
      }
      throw new Error(`Unsupported payroll job name: ${job.name}`);
    },
    {
      connection: options.connection,
      concurrency: options.concurrency ?? 4,
    },
  );

  worker.on("failed", (job, error) => {
    if (!job) { return; }
    const maxAttempts = job.opts.attempts ?? 1;
    if (job.attemptsMade >= maxAttempts) {
      void options.payrollService.markRunFailed(job.data.runId, error.message);
    }
  });

  return worker;
}
