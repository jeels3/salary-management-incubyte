import { z } from "zod";
import {
  salaryAnalyticsResponseSchema,
  type AnalyticsMetric,
} from "../schemas/analytics.schemas";

export class AnalyticsApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "AnalyticsApiError";
  }
}

const errorSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string().optional(),
  }),
});

const errorMessages: Record<string, string> = {
  INVALID_ANALYTICS_QUERY: "Check the salary range or analytics filters and try again.",
  INVALID_REQUEST: "Please check the entered filter values and try again.",
  INVALID_SESSION: "Your session has expired. Please sign in again.",
};

async function readApiResponse(response: Response): Promise<unknown> {
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const parsed = errorSchema.safeParse(payload);
    const code = parsed.success ? parsed.data.error.code : "HTTP_ERROR";
    const message = errorMessages[code] ?? "Something went wrong. Please try again.";
    throw new AnalyticsApiError(response.status, code, message);
  }
  return payload;
}

export function analyticsErrorMessage(error: unknown): string {
  return error instanceof AnalyticsApiError ? error.message : "Something went wrong. Please try again.";
}

export interface AnalyticsFilters {
  metric: AnalyticsMetric;
  periodYear?: number;
  periodMonth?: number;
  country?: string;
  department?: string;
  employmentType?: "FULL_TIME" | "PART_TIME" | "CONTRACT";
  employeeStatus?: "ACTIVE" | "INACTIVE";
  minSalaryUsd?: string;
  maxSalaryUsd?: string;
}

export function createAnalyticsApi(fetchRequest: typeof fetch = fetch) {
  return {
    async getSalaryAnalytics(token: string, filters: AnalyticsFilters) {
      const params = new URLSearchParams();
      params.set("metric", filters.metric);
      if (filters.periodYear !== undefined) {
        params.set("periodYear", String(filters.periodYear));
      }
      if (filters.periodMonth !== undefined) {
        params.set("periodMonth", String(filters.periodMonth));
      }
      if (filters.country) {
        params.set("country", filters.country);
      }
      if (filters.department) {
        params.set("department", filters.department);
      }
      if (filters.employmentType) {
        params.set("employmentType", filters.employmentType);
      }
      if (filters.employeeStatus) {
        params.set("employeeStatus", filters.employeeStatus);
      }
      if (filters.minSalaryUsd?.trim()) {
        params.set("minSalaryUsd", filters.minSalaryUsd.trim());
      }
      if (filters.maxSalaryUsd?.trim()) {
        params.set("maxSalaryUsd", filters.maxSalaryUsd.trim());
      }

      let response: Response;
      try {
        response = await fetchRequest(`/api/analytics/salary?${params.toString()}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
      } catch {
        throw new AnalyticsApiError(0, "NETWORK_ERROR", "Unable to reach the server. Please try again.");
      }

      const payload = await readApiResponse(response);
      return salaryAnalyticsResponseSchema.parse(payload).data;
    },
  };
}

export type AnalyticsApi = ReturnType<typeof createAnalyticsApi>;
