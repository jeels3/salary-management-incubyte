import type { AnalyticsErrorCode } from "./analytics.types.js";

export class AnalyticsError extends Error {
  constructor(
    readonly code: AnalyticsErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "AnalyticsError";
  }
}
