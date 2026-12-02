import type { FastifyInstance } from "fastify";
import type { AnalyticsService } from "../application/analytics.service.js";
import { salaryAnalyticsQuerySchema } from "./analytics.schemas.js";

export function registerAnalyticsRoutes(app: FastifyInstance, analytics: AnalyticsService) {
  app.get("/analytics/salary", async (request, reply) => {
    const query = salaryAnalyticsQuerySchema.parse(request.query);
    const report = await analytics.getSalaryAnalytics(query);
    return reply.status(200).send({ data: report });
  });
}
