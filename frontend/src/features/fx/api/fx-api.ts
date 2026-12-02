import { z } from "zod";
import {
  applicableFxRateResponseSchema,
  currencyListResponseSchema,
  currencyResponseSchema,
  fxConversionResponseSchema,
  fxRateListResponseSchema,
  fxRateResponseSchema,
} from "../schemas/fx.schemas";
import type {
  CurrencyFormValues,
  FxConvertFormValues,
  FxRateFormValues,
} from "../schemas/fx.schemas";

export class FxApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "FxApiError";
  }
}

const errorSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string().optional(),
  }),
});

const errorMessages: Record<string, string> = {
  CURRENCY_ALREADY_EXISTS: "A currency with this code already exists.",
  CURRENCY_NOT_FOUND: "This currency could not be found.",
  INVALID_CURRENCY: "Please check the currency code, name, and precision.",
  USD_CANNOT_BE_DEACTIVATED: "USD is the base reporting currency and must remain active.",
  USD_RATE_IS_FIXED: "USD always uses a fixed 1:1 rate against USD.",
  FX_RATE_ALREADY_EXISTS: "An FX rate for this currency and effective date already exists.",
  INVALID_FX_RATE: "FX rate must be greater than zero.",
  INVALID_EFFECTIVE_DATE: "Enter a valid effective date in YYYY-MM-DD format.",
  INVALID_AMOUNT: "Enter a non-negative amount.",
  UNSUPPORTED_CURRENCY: "Select a supported active currency.",
  INVALID_REQUEST: "Please check the entered values and try again.",
  INVALID_SESSION: "Your session has expired. Please sign in again.",
};

async function readApiResponse(response: Response): Promise<unknown> {
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const parsed = errorSchema.safeParse(payload);
    const code = parsed.success ? parsed.data.error.code : "HTTP_ERROR";
    const message = errorMessages[code] ?? "Something went wrong. Please try again.";
    throw new FxApiError(response.status, code, message);
  }
  return payload;
}

export function fxErrorMessage(error: unknown): string {
  return error instanceof FxApiError ? error.message : "Something went wrong. Please try again.";
}

export function createFxApi(fetchRequest: typeof fetch = fetch) {
  async function request<T>(url: string, token: string, schema: z.ZodType<T>, init: RequestInit = {}) {
    let response: Response;
    try {
      response = await fetchRequest(url, {
        ...init,
        headers: {
          ...(init.body ? { "Content-Type": "application/json" } : {}),
          Authorization: `Bearer ${token}`,
          ...init.headers,
        },
      });
    } catch {
      throw new FxApiError(0, "NETWORK_ERROR", "Unable to reach the server. Please try again.");
    }

    const payload = await readApiResponse(response);
    return schema.parse(payload);
  }

  return {
    async listCurrencies(token: string, includeInactive = true) {
      const qs = includeInactive ? "?includeInactive=true" : "";
      const body = await request(`/api/currencies${qs}`, token, currencyListResponseSchema);
      return body.data;
    },

    async createCurrency(token: string, values: CurrencyFormValues) {
      const body = await request("/api/currencies", token, currencyResponseSchema, {
        method: "POST",
        body: JSON.stringify({
          code: values.code.trim().toUpperCase(),
          name: values.name.trim(),
          decimalPrecision: values.decimalPrecision,
          isActive: values.isActive,
        }),
      });
      return body.data;
    },

    async updateCurrency(
      token: string,
      code: string,
      values: { name?: string; decimalPrecision?: number; isActive?: boolean },
    ) {
      const body = await request(
        `/api/currencies/${encodeURIComponent(code.trim().toUpperCase())}`,
        token,
        currencyResponseSchema,
        {
          method: "PATCH",
          body: JSON.stringify(values),
        },
      );
      return body.data;
    },

    async listFxRates(token: string, filters: { currencyCode?: string; asOf?: string } = {}) {
      const params = new URLSearchParams();
      if (filters.currencyCode?.trim()) {
        params.set("currencyCode", filters.currencyCode.trim().toUpperCase());
      }
      if (filters.asOf?.trim()) {
        params.set("asOf", filters.asOf.trim());
      }
      const qs = params.toString();
      const body = await request(`/api/fx-rates${qs ? `?${qs}` : ""}`, token, fxRateListResponseSchema);
      return body.data;
    },

    async createFxRate(token: string, values: FxRateFormValues) {
      const body = await request("/api/fx-rates", token, fxRateResponseSchema, {
        method: "POST",
        body: JSON.stringify({
          currencyCode: values.currencyCode.trim().toUpperCase(),
          ratePerUsd: values.ratePerUsd.trim(),
          effectiveDate: values.effectiveDate.trim(),
        }),
      });
      return body.data;
    },

    async getApplicableRate(token: string, currencyCode: string, asOf: string) {
      const params = new URLSearchParams({
        currencyCode: currencyCode.trim().toUpperCase(),
        asOf: asOf.trim(),
      });
      const body = await request(`/api/fx-rates/applicable?${params.toString()}`, token, applicableFxRateResponseSchema);
      return body.data;
    },

    async convertToUsd(token: string, values: FxConvertFormValues) {
      const body = await request("/api/fx-rates/convert", token, fxConversionResponseSchema, {
        method: "POST",
        body: JSON.stringify({
          currencyCode: values.currencyCode.trim().toUpperCase(),
          amount: values.amount.trim(),
          asOf: values.asOf.trim(),
        }),
      });
      return body.data;
    },
  };
}

export type FxApi = ReturnType<typeof createFxApi>;
