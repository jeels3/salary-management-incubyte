import { keepPreviousData, queryOptions } from "@tanstack/react-query";
import { analyticsKeys } from "../../../shared/api/query-keys";
import type { AnalyticsApi, AnalyticsFilters } from "./analytics-api";

export function analyticsReportQueryOptions(
  api: AnalyticsApi,
  filters: AnalyticsFilters,
  navigationKey: string,
  enabled: boolean,
) {
  return queryOptions({
    queryKey: analyticsKeys.report(filters, navigationKey),
    queryFn: () => api.getSalaryAnalytics(filters),
    enabled,
    placeholderData: keepPreviousData,
  });
}
