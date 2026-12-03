import { z } from "zod";

const errorResponseSchema = z.object({
  error: z.object({ code: z.string() }),
});

const inFlightRefreshes = new WeakMap<typeof fetch, Promise<boolean>>();

function shouldAttemptRefresh(url: string): boolean {
  const pathOnly = url.split("?")[0];
  return !(
    pathOnly.endsWith("/auth/login") ||
    pathOnly.endsWith("/auth/register") ||
    pathOnly.endsWith("/auth/refresh")
  );
}

async function refreshAccessSession(fetchRequest: typeof fetch): Promise<boolean> {
  const existing = inFlightRefreshes.get(fetchRequest);
  if (existing) {
    return existing;
  }
  const promise = (async () => {
    try {
      const response = await fetchRequest("/api/auth/refresh", {
        method: "POST",
        cache: "no-store",
        credentials: "same-origin",
      });
      return response.ok;
    } catch {
      return false;
    } finally {
      inFlightRefreshes.delete(fetchRequest);
    }
  })();
  inFlightRefreshes.set(fetchRequest, promise);
  return promise;
}

interface ApiClientOptions {
  fetchRequest?: typeof fetch;
  baseUrl?: string;
  errorMessages: Readonly<Record<string, string>>;
  createError(status: number, code: string, message: string): Error;
  networkErrorMessage?: string;
}

export function createApiClient({
  fetchRequest = fetch,
  baseUrl = "",
  errorMessages,
  createError,
  networkErrorMessage = "We couldn't reach ACME. Check your connection and try again.",
}: ApiClientOptions) {
  return async function request<T>(path: string, schema: z.ZodType<T>, init: RequestInit = {}): Promise<T> {
    const headers = new Headers(init.headers);
    if (init.body && !headers.has("Content-Type")) {
      headers.set("Content-Type", "application/json");
    }

    const requestUrl = `${baseUrl}${path}`;
    const send = () =>
      fetchRequest(requestUrl, {
        ...init,
        headers,
        cache: "no-store",
        credentials: "same-origin",
      });

    let response: Response;
    try {
      response = await send();
      if (response.status === 401 && shouldAttemptRefresh(requestUrl)) {
        const refreshed = await refreshAccessSession(fetchRequest);
        if (refreshed) {
          response = await send();
        }
      }
    } catch {
      throw createError(0, "NETWORK_ERROR", networkErrorMessage);
    }

    const unexpectedResponse = () => createError(
      502, "UNEXPECTED_RESPONSE", "We received an unexpected response. Please try again.",
    );
    let payload: unknown = null;
    if (response.status !== 204) {
      try {
        payload = await response.json();
      } catch {
        if (response.ok) {
          throw unexpectedResponse();
        }
      }
    }

    if (!response.ok) {
      const parsed = errorResponseSchema.safeParse(payload);
      const code = parsed.success ? parsed.data.error.code : "HTTP_ERROR";
      const message = Object.hasOwn(errorMessages, code)
        ? errorMessages[code]
        : "Something went wrong. Please try again.";
      throw createError(response.status, code, message);
    }

    const parsed = schema.safeParse(payload);
    if (!parsed.success) {
      throw unexpectedResponse();
    }
    return parsed.data;
  };
}
