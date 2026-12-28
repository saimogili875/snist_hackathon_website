import { getClientIp, getClientIpHash } from "@/lib/http";
import { SESSION_COOKIE_NAME, extractCookieValue } from "@/modules/auth/session";
import type { RequestContext } from "@/modules/auth/service";

export function buildRequestContext(request: Request): RequestContext {
  return {
    ip: getClientIp(request),
    ipHash: getClientIpHash(request),
    userAgent: request.headers.get("user-agent") ?? undefined,
    requestId: request.headers.get("x-request-id") ?? undefined,
    previousRawSessionToken: extractCookieValue(request.headers.get("cookie"), SESSION_COOKIE_NAME),
  };
}
