export interface PayrollRunJobPayload {
  runId: string;
}

export interface PayrollBatchJobPayload {
  runId: string;
  batchIndex: number;
  employeeIds: string[];
}

export interface PayrollQueue {
  enqueueRun(payload: PayrollRunJobPayload): Promise<void>;
  enqueueBatches(batches: readonly PayrollBatchJobPayload[]): Promise<void>;
}
