import crypto from "node:crypto";
import { hash, verify } from "@node-rs/argon2";

const ARGON2_OPTIONS = {
  algorithm: 2, // Argon2id
  memoryCost: 65536,
  timeCost: 3,
  parallelism: 1,
} as const;

// Precomputed dummy hash used to equalize login latency when email does not exist.
let dummyPasswordHashPromise: Promise<string> | null = null;

export function hashPassword(password: string): Promise<string> {
  return hash(password, ARGON2_OPTIONS);
}

export async function verifyPassword(password: string, passwordHash: string): Promise<boolean> {
  try {
    return await verify(passwordHash, password, ARGON2_OPTIONS);
  } catch {
    return false;
  }
}

export async function verifyDummyPassword(password: string): Promise<false> {
  if (!dummyPasswordHashPromise) {
    dummyPasswordHashPromise = hashPassword(crypto.randomBytes(32).toString("hex"));
  }
  const dummy = await dummyPasswordHashPromise;
  await verifyPassword(password, dummy);
  return false;
}

export function sha256Hex(input: string | Buffer): string {
  return crypto.createHash("sha256").update(input).digest("hex");
}

export function hmacSha256Hex(secret: string, payload: string | Buffer): string {
  return crypto.createHmac("sha256", secret).update(payload).digest("hex");
}

export function timingSafeEqualStrings(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) {
    // Compare against itself to keep branch timing flat on length mismatch.
    crypto.timingSafeEqual(bufA, bufA);
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

export function generateOpaqueToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString("base64url");
}

export function generateOtp6Digit(): string {
  return String(crypto.randomInt(0, 1_000_000)).padStart(6, "0");
}

export function hashOtpCode(pepper: string, purpose: string, email: string, code: string): string {
  const normalizedEmail = email.trim().toLowerCase();
  return hmacSha256Hex(pepper, `otp:${purpose}:${normalizedEmail}:${code}`);
}

export function hashPiiForLookup(pepper: string, value: string): string {
  return hmacSha256Hex(pepper, `pii:${value.trim().toLowerCase()}`);
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function maskPhone(phone: string): string {
  const digits = phone.replace(/[^\d+]/g, "");
  if (digits.length <= 4) return "****";
  return `${digits.slice(0, 3)}${"*".repeat(Math.max(2, digits.length - 7))}${digits.slice(-4)}`;
}

export function maskEmail(email: string): string {
  const [local, domain] = email.split("@");
  if (!local || !domain) return "***";
  const visible = local.length <= 2 ? local[0] ?? "*" : local.slice(0, 2);
  return `${visible}***@${domain}`;
}
