import type { FastifyRequest } from "fastify";

export const ACCESS_COOKIE_NAME = "acme_access";
export const REFRESH_COOKIE_NAME = "acme_refresh";
const ACCESS_MAX_AGE_SECONDS = 15 * 60;
const REFRESH_MAX_AGE_SECONDS = 8 * 60 * 60;

function readNamedCookie(cookieHeader: string | undefined, targetName: string): string | null {
  if (!cookieHeader) {
    return null;
  }
  for (const part of cookieHeader.split(";")) {
    const separatorIndex = part.indexOf("=");
    if (separatorIndex === -1) {
      continue;
    }
    const name = part.slice(0, separatorIndex).trim();
    if (name === targetName) {
      const value = part.slice(separatorIndex + 1).trim();
      return value ? decodeURIComponent(value) : null;
    }
  }
  return null;
}

export function readAccessCookie(cookieHeader: string | undefined): string | null {
  return readNamedCookie(cookieHeader, ACCESS_COOKIE_NAME);
}

export function readRefreshCookie(cookieHeader: string | undefined): string | null {
  return readNamedCookie(cookieHeader, REFRESH_COOKIE_NAME);
}

export function shouldUseSecureCookie(request: Pick<FastifyRequest, "headers" | "protocol">): boolean {
  if (request.protocol === "https") {
    return true;
  }
  const forwardedProto = request.headers["x-forwarded-proto"];
  if (typeof forwardedProto === "string" && forwardedProto.split(",")[0]?.trim() === "https") {
    return true;
  }
  return process.env.NODE_ENV === "production";
}

function formatCookie(name: string, value: string, maxAgeSeconds: number, secure: boolean): string {
  const attributes = [
    `${name}=${encodeURIComponent(value)}`,
    "HttpOnly",
    "SameSite=Lax",
    "Path=/",
    `Max-Age=${maxAgeSeconds}`,
  ];
  if (secure) {
    attributes.push("Secure");
  }
  return attributes.join("; ");
}

export function buildAuthCookies(
  tokens: { accessToken: string; refreshToken: string },
  secure: boolean,
): string[] {
  return [
    formatCookie(ACCESS_COOKIE_NAME, tokens.accessToken, ACCESS_MAX_AGE_SECONDS, secure),
    formatCookie(REFRESH_COOKIE_NAME, tokens.refreshToken, REFRESH_MAX_AGE_SECONDS, secure),
  ];
}

export function buildClearedAuthCookies(secure: boolean): string[] {
  return [
    formatCookie(ACCESS_COOKIE_NAME, "", 0, secure),
    formatCookie(REFRESH_COOKIE_NAME, "", 0, secure),
  ];
}
