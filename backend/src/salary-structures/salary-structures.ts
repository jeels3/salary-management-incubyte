import type { PrismaClient } from "../generated/prisma/client.js";
import { SalaryStructureService } from "./application/salary-structure.service.js";
import { PrismaSalaryStructureRepository } from "./infrastructure/prisma-salary-structure.repository.js";

export function createSalaryStructureService(
  database: Pick<
    PrismaClient,
    | "employee"
    | "currency"
    | "salaryComponent"
    | "salaryTemplate"
    | "salaryStructure"
    | "salaryStructureComponent"
    | "payrollRecord"
  > & { $transaction?: PrismaClient["$transaction"] },
): SalaryStructureService {
  return new SalaryStructureService(new PrismaSalaryStructureRepository(database));
}
