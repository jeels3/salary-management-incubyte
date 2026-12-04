export interface PayrollRunJobPayload {
  runId: string;
}

export interface PayrollBatchJobPayload {
  runId: string;
  batchIndex: number;
  employeeIds: string[];
  ratesByCurrency?: Record<string, { id: string; ratePerUsd: string }>;
}

export interface PayrollQueue {
  enqueueRun(payload: PayrollRunJobPayload): Promise<void>;
  enqueueBatches(batches: readonly PayrollBatchJobPayload[]): Promise<void>;
}
