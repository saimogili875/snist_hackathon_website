const OPAQUE_QR_TOKEN_REGEX = /^ns27\.[A-Za-z0-9_-]{8,64}\.[a-f0-9]{32}$/;

/**
 * Pure client-safe filter for camera QR payloads before calling the server resolve endpoint.
 * Server-side HMAC signature, revocation, and role verification remain authoritative.
 */
export function extractQrTokenFromScan(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 128) return null;
  if (!OPAQUE_QR_TOKEN_REGEX.test(trimmed)) return null;
  return trimmed;
}

