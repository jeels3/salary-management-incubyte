import { compareFractions, parseDecimalFraction } from "../../salary-calculation/domain/decimal.js";
import { AnalyticsError } from "../domain/analytics.errors.js";
import type { AnalyticsRepository } from "../domain/analytics.repository.js";
import type { AnalyticsQuery, AnalyticsReport } from "../domain/analytics.types.js";

export class AnalyticsService {
  constructor(private readonly repository: AnalyticsRepository) {}

  async getSalaryAnalytics(query: AnalyticsQuery): Promise<AnalyticsReport> {
    if (query.minSalaryUsd && query.maxSalaryUsd) {
      const min = parseDecimalFraction(query.minSalaryUsd);
      const max = parseDecimalFraction(query.maxSalaryUsd);
      if (compareFractions(min, max) > 0) {
        throw new AnalyticsError(
          "INVALID_ANALYTICS_QUERY",
          "Minimum salary filter cannot exceed maximum salary filter",
        );
      }
    }
    return this.repository.queryReport(query);
  }
}
