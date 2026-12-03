import type { PrismaClient } from "../generated/prisma/client.js";
import { SalaryTemplateService } from "./application/salary-template.service.js";
import { PrismaSalaryTemplateRepository } from "./infrastructure/prisma-salary-template.repository.js";

export function createSalaryTemplateService(
  database: Pick<
    PrismaClient,
    "currency" | "salaryComponent" | "salaryTemplate" | "salaryTemplateComponent"
  > & { $transaction?: PrismaClient["$transaction"] },
): SalaryTemplateService {
  return new SalaryTemplateService(new PrismaSalaryTemplateRepository(database));
}
