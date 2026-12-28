import crypto from "node:crypto";
import { hmacSha256Hex, sha256Hex, timingSafeEqualStrings } from "@/lib/crypto";
import { getEnv } from "@/lib/env";

/**
 * Generates an opaque HMAC-signed QR token bound to a random QR record UUID.
 * Zero PII is embedded. Only the SHA-256 hash is persisted in `qr_tokens.token_hash`.
 * Revoking the row and creating a new UUID immediately invalidates old tokens.
 */
export function deriveQrTokenFromId(qrTokenId: string): {
  rawToken: string;
  tokenHash: string;
} {
  const sig = hmacSha256Hex(getEnv().QR_SIGNING_SECRET, `qr:${qrTokenId}`).slice(0, 32);
  const rawToken = `ns27.${qrTokenId}.${sig}`;
  return { rawToken, tokenHash: sha256Hex(rawToken) };
}

export function issueOpaqueQrToken(): {
  qrTokenId: string;
  rawToken: string;
  tokenHash: string;
} {
  const qrTokenId = crypto.randomUUID();
  const derived = deriveQrTokenFromId(qrTokenId);
  return { qrTokenId, ...derived };
}

export function verifyOpaqueQrTokenFormat(rawToken: string): {
  valid: boolean;
  qrTokenId?: string;
  tokenHash?: string;
} {
  const trimmed = rawToken.trim();
  const parts = trimmed.split(".");
  if (parts.length !== 3 || parts[0] !== "ns27" || !parts[1] || !parts[2]) {
    return { valid: false };
  }
  const [, qrTokenId, providedSig] = parts;
  const expectedSig = hmacSha256Hex(getEnv().QR_SIGNING_SECRET, `qr:${qrTokenId}`).slice(0, 32);
  if (!timingSafeEqualStrings(providedSig, expectedSig)) {
    return { valid: false };
  }
  return { valid: true, qrTokenId, tokenHash: sha256Hex(trimmed) };
}
