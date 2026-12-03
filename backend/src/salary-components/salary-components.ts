import type { PrismaClient } from "../generated/prisma/client.js";
import { SalaryComponentService } from "./application/salary-component.service.js";
import { PrismaSalaryComponentRepository } from "./infrastructure/prisma-salary-component.repository.js";

export function createSalaryComponentService(
  database: Pick<PrismaClient, "currency" | "salaryComponent">,
): SalaryComponentService {
  return new SalaryComponentService(new PrismaSalaryComponentRepository(database));
}
