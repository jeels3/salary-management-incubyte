import type { FastifyRequest } from "fastify";

const SESSION_COOKIE_NAME = "acme_session";
const SESSION_MAX_AGE_SECONDS = 8 * 60 * 60;

export function readSessionCookie(cookieHeader: string | undefined): string | null {
  if (!cookieHeader) {
    return null;
  }
  for (const part of cookieHeader.split(";")) {
    const separatorIndex = part.indexOf("=");
    if (separatorIndex === -1) {
      continue;
    }
    const name = part.slice(0, separatorIndex).trim();
    if (name === SESSION_COOKIE_NAME) {
      const value = part.slice(separatorIndex + 1).trim();
      return value ? decodeURIComponent(value) : null;
    }
  }
  return null;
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

function formatSessionCookie(value: string, maxAgeSeconds: number, secure: boolean): string {
  const attributes = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(value)}`,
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

export function buildSessionCookie(token: string, secure: boolean): string {
  return formatSessionCookie(token, SESSION_MAX_AGE_SECONDS, secure);
}

export function buildClearedSessionCookie(secure: boolean): string {
  return formatSessionCookie("", 0, secure);
}
