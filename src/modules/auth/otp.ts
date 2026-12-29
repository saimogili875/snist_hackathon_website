import type { OtpPurpose, Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import {
  generateOtp6Digit,
  hashOtpCode,
  hmacSha256Hex,
  normalizeEmail,
  timingSafeEqualStrings,
} from "@/lib/crypto";
import { getEnv } from "@/lib/env";
import { AppError } from "@/lib/errors";

export const OTP_EXPIRY_MINUTES = 10;
export const OTP_MAX_ATTEMPTS = 5;
export const OTP_RESEND_COOLDOWN_SECONDS = 90;
const GRANT_TTL_MS = 15 * 60 * 1000;

export interface VerificationGrantPayload {
  otpId: string;
  email: string;
  purpose: OtpPurpose;
  exp: number;
}

export function signVerificationGrant(payload: VerificationGrantPayload, pepper = getEnv().OTP_PEPPER): string {
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = hmacSha256Hex(pepper, `otp-grant:${encoded}`);
  return `${encoded}.${sig}`;
}

export function verifyVerificationGrant(
  token: string,
  expectedPurpose: OtpPurpose,
  expectedEmail: string,
  pepper = getEnv().OTP_PEPPER,
  nowMs = Date.now(),
): VerificationGrantPayload {
  const parts = token.split(".");
  if (parts.length !== 2) {
    throw new AppError(400, "INVALID_VERIFICATION", "Verification token is invalid or expired.");
  }
  const [encoded, providedSig] = parts;
  if (!encoded || !providedSig) {
    throw new AppError(400, "INVALID_VERIFICATION", "Verification token is invalid or expired.");
  }

  const expectedSig = hmacSha256Hex(pepper, `otp-grant:${encoded}`);
  if (!timingSafeEqualStrings(providedSig, expectedSig)) {
    throw new AppError(400, "INVALID_VERIFICATION", "Verification token is invalid or expired.");
  }

  let parsed: VerificationGrantPayload;
  try {
    parsed = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as VerificationGrantPayload;
  } catch {
    throw new AppError(400, "INVALID_VERIFICATION", "Verification token is invalid or expired.");
  }

  if (
    !parsed.otpId ||
    parsed.purpose !== expectedPurpose ||
    normalizeEmail(parsed.email) !== normalizeEmail(expectedEmail) ||
    typeof parsed.exp !== "number" ||
    parsed.exp <= nowMs
  ) {
    throw new AppError(400, "INVALID_VERIFICATION", "Verification token is invalid or expired.");
  }

  return parsed;
}

export async function createOtpChallenge(params: {
  email: string;
  purpose: OtpPurpose;
  userId?: string | null;
  ipHash?: string;
}): Promise<{ otpId: string; code: string; expiresAt: Date; resendAvailableAt: Date }> {
  const email = normalizeEmail(params.email);
  const now = new Date();

  const latest = await db.otp.findFirst({
    where: { email, purpose: params.purpose },
    orderBy: { createdAt: "desc" },
    select: { resendAvailableAt: true },
  });

  if (latest && latest.resendAvailableAt.getTime() > now.getTime()) {
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((latest.resendAvailableAt.getTime() - now.getTime()) / 1000),
    );
    throw new AppError(
      429,
      "OTP_COOLDOWN",
      "Please wait before requesting another verification code.",
      undefined,
      retryAfterSeconds,
    );
  }

  const code = generateOtp6Digit();
  const codeHash = hashOtpCode(getEnv().OTP_PEPPER, params.purpose, email, code);
  const expiresAt = new Date(now.getTime() + OTP_EXPIRY_MINUTES * 60 * 1000);
  const resendAvailableAt = new Date(now.getTime() + OTP_RESEND_COOLDOWN_SECONDS * 1000);

  const createdOtp = await db.$transaction(async (tx) => {
    // Invalidate any previous unconsumed OTPs for the same email & purpose.
    await tx.otp.updateMany({
      where: { email, purpose: params.purpose, consumedAt: null },
      data: { consumedAt: now },
    });

    return tx.otp.create({
      data: {
        email,
        userId: params.userId ?? null,
        purpose: params.purpose,
        codeHash,
        attempts: 0,
        maxAttempts: OTP_MAX_ATTEMPTS,
        expiresAt,
        resendAvailableAt,
        ipHash: params.ipHash,
      },
      select: { id: true },
    });
  });

  return { otpId: createdOtp.id, code, expiresAt, resendAvailableAt };
}

/**
 * Verifies a 6-digit OTP atomically (enforcing expiry, max 5 attempts, and purpose scope).
 * Does NOT consume the OTP yet so the subsequent register/password-reset transaction
 * can atomically consume it (`consumed_at IS NULL`) for strict single-use guarantees.
 */
export async function verifyOtpChallenge(params: {
  email: string;
  purpose: OtpPurpose;
  code: string;
}): Promise<{ verificationToken: string; expiresAt: Date }> {
  const email = normalizeEmail(params.email);
  const now = new Date();
  const expectedHash = hashOtpCode(getEnv().OTP_PEPPER, params.purpose, email, params.code);

  const outcome = await db.$transaction(async (tx) => {
    const otp = await tx.otp.findFirst({
      where: { email, purpose: params.purpose, consumedAt: null },
      orderBy: { createdAt: "desc" },
    });

    if (!otp) return { ok: false as const, reason: "MISSING" };
    if (otp.expiresAt.getTime() <= now.getTime()) return { ok: false as const, reason: "EXPIRED" };
    if (otp.attempts >= otp.maxAttempts) return { ok: false as const, reason: "LOCKED" };

    const updated = await tx.otp.updateMany({
      where: {
        id: otp.id,
        consumedAt: null,
        attempts: { lt: otp.maxAttempts },
      },
      data: { attempts: { increment: 1 } },
    });

    if (updated.count === 0) return { ok: false as const, reason: "LOCKED" };

    if (!timingSafeEqualStrings(expectedHash, otp.codeHash)) {
      return { ok: false as const, reason: "WRONG_CODE" };
    }

    return { ok: true as const, otpId: otp.id };
  });

  if (!outcome.ok) {
    throw new AppError(400, "INVALID_OTP", "The verification code is invalid or expired.");
  }

  const exp = now.getTime() + GRANT_TTL_MS;
  const verificationToken = signVerificationGrant({
    otpId: outcome.otpId,
    email,
    purpose: params.purpose,
    exp,
  });

  return { verificationToken, expiresAt: new Date(exp) };
}

/**
 * Atomically consumes a verified OTP inside the caller's DB transaction.
 * Prevents replay even under concurrent requests using the same verification token.
 */
export async function consumeVerifiedOtpGrant(
  tx: Prisma.TransactionClient,
  params: {
    verificationToken: string;
    expectedPurpose: OtpPurpose;
    expectedEmail: string;
  },
): Promise<{ otpId: string }> {
  const payload = verifyVerificationGrant(
    params.verificationToken,
    params.expectedPurpose,
    params.expectedEmail,
  );
  const now = new Date();

  const consumed = await tx.otp.updateMany({
    where: {
      id: payload.otpId,
      email: normalizeEmail(params.expectedEmail),
      purpose: params.expectedPurpose,
      consumedAt: null,
    },
    data: { consumedAt: now },
  });

  if (consumed.count !== 1) {
    throw new AppError(400, "INVALID_VERIFICATION", "Verification token has already been used or expired.");
  }

  return { otpId: payload.otpId };
}

/**
 * Atomically verifies a 6-digit OTP and consumes it in a single transaction
 * (for one-step flows such as LOGIN_OTP). Enforces expiry, max 5 attempts,
 * purpose scope, and strict single-use.
 */
export async function verifyAndConsumeOtpCode(params: {
  email: string;
  purpose: OtpPurpose;
  code: string;
}): Promise<{ otpId: string }> {
  const email = normalizeEmail(params.email);
  const now = new Date();
  const expectedHash = hashOtpCode(getEnv().OTP_PEPPER, params.purpose, email, params.code);

  const outcome = await db.$transaction(async (tx) => {
    const otp = await tx.otp.findFirst({
      where: { email, purpose: params.purpose, consumedAt: null },
      orderBy: { createdAt: "desc" },
    });

    if (!otp) return { ok: false as const };
    if (otp.expiresAt.getTime() <= now.getTime()) return { ok: false as const };
    if (otp.attempts >= otp.maxAttempts) return { ok: false as const };

    const updated = await tx.otp.updateMany({
      where: {
        id: otp.id,
        consumedAt: null,
        attempts: { lt: otp.maxAttempts },
      },
      data: { attempts: { increment: 1 } },
    });
    if (updated.count === 0) return { ok: false as const };

    if (!timingSafeEqualStrings(expectedHash, otp.codeHash)) {
      return { ok: false as const };
    }

    const consumed = await tx.otp.updateMany({
      where: {
        id: otp.id,
        consumedAt: null,
        expiresAt: { gt: now },
      },
      data: { consumedAt: now },
    });
    if (consumed.count !== 1) return { ok: false as const };

    return { ok: true as const, otpId: otp.id };
  });

  if (!outcome.ok) {
    throw new AppError(401, "INVALID_OTP", "The verification code is invalid or expired.");
  }

  return { otpId: outcome.otpId };
}
