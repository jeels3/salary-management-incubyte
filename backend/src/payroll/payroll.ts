import type { PrismaClient } from "../generated/prisma/client.js";
import { PayrollService } from "./application/payroll.service.js";
import type { PayrollQueue } from "./domain/payroll-queue.js";
import type { PayrollRunRepository } from "./domain/payroll.repository.js";
import { PdfkitSalarySlipRenderer } from "./infrastructure/pdfkit-salary-slip-renderer.js";
import { PrismaPayrollRunRepository } from "./infrastructure/prisma-payroll-run.repository.js";
import { PrismaPayrollRepository } from "./infrastructure/prisma-payroll.repository.js";

export function createPayrollService(
  database: Pick<
    PrismaClient,
    | "$queryRaw"
    | "employee"
    | "employmentPeriod"
    | "salaryStructure"
    | "fxRate"
    | "payrollRecord"
    | "payrollRecordComponent"
    | "payrollRun"
    | "unpaidLeaveRecord"
    | "unpaidLeaveEntry"
  > & { $transaction?: PrismaClient["$transaction"] },
  options: {
    queue?: PayrollQueue;
    runRepository?: PayrollRunRepository;
    batchSize?: number;
  } = {},
): PayrollService {
  return new PayrollService(
    new PrismaPayrollRepository(database),
    () => new Date(),
    new PdfkitSalarySlipRenderer(),
    options.runRepository ?? new PrismaPayrollRunRepository(database),
    options.queue,
    options.batchSize,
  );
}
