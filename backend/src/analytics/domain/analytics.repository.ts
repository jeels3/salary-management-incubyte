import type { AnalyticsQuery, AnalyticsReport } from "./analytics.types.js";

export interface AnalyticsRepository {
  queryReport(query: AnalyticsQuery): Promise<AnalyticsReport>;
}
