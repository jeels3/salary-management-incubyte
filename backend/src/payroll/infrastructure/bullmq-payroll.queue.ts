import { Queue, type ConnectionOptions } from "bullmq";
import type {
  PayrollBatchJobPayload,
  PayrollQueue,
  PayrollRunJobPayload,
} from "../domain/payroll-queue.js";

export const DEFAULT_PAYROLL_QUEUE_NAME = "payroll-generation";
export const PLAN_PAYROLL_RUN_JOB = "plan-payroll-run";
export const PROCESS_PAYROLL_BATCH_JOB = "process-payroll-batch";

export class BullmqPayrollQueue implements PayrollQueue {
  private readonly queue: Queue<PayrollRunJobPayload | PayrollBatchJobPayload>;

  constructor(
    connection: ConnectionOptions,
    queueName: string = DEFAULT_PAYROLL_QUEUE_NAME,
  ) {
    this.queue = new Queue(queueName, {
      connection,
      defaultJobOptions: {
        attempts: 3,
        backoff: { type: "exponential", delay: 500 },
        removeOnComplete: 200,
        removeOnFail: 200,
      },
    });
  }

  async enqueueRun(payload: PayrollRunJobPayload): Promise<void> {
    await this.queue.add(PLAN_PAYROLL_RUN_JOB, payload, {
      jobId: `run-${payload.runId}`,
    });
  }

  async enqueueBatches(batches: readonly PayrollBatchJobPayload[]): Promise<void> {
    if (batches.length === 0) { return; }
    await this.queue.addBulk(
      batches.map((batch) => ({
        name: PROCESS_PAYROLL_BATCH_JOB,
        data: batch,
        opts: { jobId: `batch-${batch.runId}-${batch.batchIndex}` },
      })),
    );
  }

  async close(): Promise<void> {
    await this.queue.close();
  }
}
