import type { PrismaClient } from "../generated/prisma/client.js";
import { AnalyticsService } from "./application/analytics.service.js";
import { PrismaAnalyticsRepository } from "./infrastructure/prisma-analytics.repository.js";

export function createAnalyticsService(database: Pick<PrismaClient, "$queryRaw">): AnalyticsService {
  return new AnalyticsService(new PrismaAnalyticsRepository(database));
}
