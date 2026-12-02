import { aggregateFinalizedRecords, type AnalyticsRecordRowInput } from "../../src/analytics/domain/analytics-aggregator.js";
import type { AnalyticsRepository } from "../../src/analytics/domain/analytics.repository.js";
import type { AnalyticsQuery, AnalyticsReport } from "../../src/analytics/domain/analytics.types.js";

export class InMemoryAnalyticsRepository implements AnalyticsRepository {
  readonly rows: AnalyticsRecordRowInput[] = [];

  async queryReport(query: AnalyticsQuery): Promise<AnalyticsReport> {
    return aggregateFinalizedRecords(this.rows, query);
  }
}
