import { hmacSha256Hex, timingSafeEqualStrings, generateOpaqueToken } from "@/lib/crypto";
import { getAllowedOrigins, getEnv } from "@/lib/env";
import { AppError } from "@/lib/errors";

export const CSRF_COOKIE_NAME = "ns27_csrf";
export const CSRF_HEADER_NAME = "x-csrf-token";

export function createCsrfToken(bindingValue: string): string {
  const nonce = generateOpaqueToken(16);
  const sig = hmacSha256Hex(getEnv().CSRF_SECRET, `${bindingValue}:${nonce}`);
  return `${nonce}.${sig}`;
}

export function verifyCsrfToken(token: string | null | undefined, bindingValue: string): boolean {
  if (!token) return false;
  const parts = token.split(".");
  if (parts.length !== 2) return false;
  const [nonce, providedSig] = parts;
  if (!nonce || !providedSig) return false;
  const expectedSig = hmacSha256Hex(getEnv().CSRF_SECRET, `${bindingValue}:${nonce}`);
  return timingSafeEqualStrings(providedSig, expectedSig);
}

/**
 * Verify Origin (preferred) or Referer matches an allow-listed origin.
 * Required for all state-changing non-webhook requests.
 */
export function assertAllowedOrigin(headers: Headers): void {
  const allowed = getAllowedOrigins();
  const originHeader = headers.get("origin");
  if (originHeader) {
    const normalized = originHeader.trim().replace(/\/+$/, "");
    if (!allowed.includes(normalized)) {
      throw new AppError(403, "CSRF_ORIGIN_MISMATCH", "Request origin is not permitted.");
    }
    return;
  }

  const refererHeader = headers.get("referer");
  if (refererHeader) {
    try {
      const refOrigin = new URL(refererHeader).origin.replace(/\/+$/, "");
      if (allowed.includes(refOrigin)) return;
    } catch {
      // Fall through to rejection
    }
  }

  throw new AppError(403, "CSRF_ORIGIN_MISSING", "Missing or invalid request origin.");
}
