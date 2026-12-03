import type { PrismaClient } from "../generated/prisma/client.js";
import { PayrollService } from "./application/payroll.service.js";
import { PrismaPayrollRepository } from "./infrastructure/prisma-payroll.repository.js";

export function createPayrollService(
  database: Pick<
    PrismaClient,
    | "employee"
    | "employmentPeriod"
    | "salaryStructure"
    | "fxRate"
    | "payrollRecord"
    | "payrollRecordComponent"
    | "unpaidLeaveRecord"
    | "unpaidLeaveEntry"
  > & { $transaction?: PrismaClient["$transaction"] },
): PayrollService {
  return new PayrollService(new PrismaPayrollRepository(database));
}
