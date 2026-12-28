import type { UserRole } from "@prisma/client";
import { AppError } from "@/lib/errors";
import {
  CSRF_COOKIE_NAME,
  CSRF_HEADER_NAME,
  assertAllowedOrigin,
  verifyCsrfToken,
} from "@/lib/csrf";
import {
  extractCookieValue,
  getSessionFromRequest,
  type AuthSession,
} from "@/modules/auth/session";

/**
 * Deny-by-default authentication guard for API route handlers.
 */
export async function requireAuth(request: Request): Promise<AuthSession> {
  const session = await getSessionFromRequest(request);
  if (!session) {
    throw new AppError(401, "UNAUTHENTICATED", "Please sign in to continue.");
  }
  return session;
}

/**
 * Deny-by-default role guard. Always checked server-side.
 */
export async function requireRole(
  request: Request,
  allowedRoles: readonly UserRole[],
): Promise<AuthSession> {
  const session = await requireAuth(request);
  if (!allowedRoles.includes(session.role)) {
    throw new AppError(403, "FORBIDDEN", "You do not have permission to access this resource.");
  }
  return session;
}

/**
 * CSRF protection for all mutating non-webhook requests:
 * 1) Origin/Referer must be in ALLOWED_ORIGINS.
 * 2) x-csrf-token must verify via HMAC against the HttpOnly ns27_csrf cookie.
 */
export function requireCsrf(request: Request): void {
  assertAllowedOrigin(request.headers);
  const csrfBinding = extractCookieValue(request.headers.get("cookie"), CSRF_COOKIE_NAME);
  const csrfToken = request.headers.get(CSRF_HEADER_NAME);
  if (!csrfBinding || !verifyCsrfToken(csrfToken, csrfBinding)) {
    throw new AppError(403, "CSRF_INVALID", "Security token missing or expired. Refresh and try again.");
  }
}
