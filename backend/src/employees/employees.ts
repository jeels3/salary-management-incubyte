import type { PrismaClient } from "../generated/prisma/client.js";
import { EmployeeService } from "./application/employee.service.js";
import { PrismaEmployeeRepository } from "./infrastructure/prisma-employee.repository.js";

export function createEmployeeService(
  database: Pick<PrismaClient, "employee" | "employmentPeriod" | "salaryStructure"> & {
    $transaction?: PrismaClient["$transaction"];
  },
): EmployeeService {
  return new EmployeeService(new PrismaEmployeeRepository(database));
}
