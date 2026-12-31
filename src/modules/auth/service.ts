import crypto from "node:crypto";
import { OtpPurpose, UserRole } from "@prisma/client";
import { db } from "@/lib/db";
import {
  generateOpaqueToken,
  hashPassword,
  hmacSha256Hex,
  maskEmail,
  normalizeEmail,
  timingSafeEqualStrings,
  verifyDummyPassword,
  verifyPassword,
} from "@/lib/crypto";
import { getEnv } from "@/lib/env";
import { AppError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { enforceRateLimit } from "@/lib/rate-limit";
import { getEmailProvider } from "@/providers/email";
import { renderOtpEmail } from "@/providers/email/templates/branded";
import { getGoogleOAuthProvider } from "@/providers/google";
import {
  OTP_EXPIRY_MINUTES,
  OTP_RESEND_COOLDOWN_SECONDS,
  consumeVerifiedOtpGrant,
  createOtpChallenge,
  verifyAndConsumeOtpCode,
  verifyOtpChallenge,
} from "@/modules/auth/otp";
import {
  createRotatedSession,
  revokeAllUserSessions,
  revokeSessionByRawToken,
  type AuthSession,
} from "@/modules/auth/session";
import type {
  LoginInput,
  LoginOtpInput,
  ResetPasswordInput,
  SendOtpInput,
  VerifyOtpInput,
} from "@/modules/auth/schemas";

export interface RequestContext {
  ip: string;
  ipHash: string;
  userAgent?: string;
  requestId?: string;
  previousRawSessionToken?: string | null;
}

const GENERIC_LOGIN_ERROR = "Invalid email or password.";
const GENERIC_RESET_SENT_MESSAGE =
  "If an account exists for that email, a verification code has been sent.";
const GENERIC_LOGIN_OTP_SENT_MESSAGE =
  "If a team-leader account exists for that email, a login code has been sent.";

async function sendOtpEmailOrReleaseChallenge(params: {
  otpId: string;
  to: string;
  subject: string;
  html: string;
  text: string;
}): Promise<void> {
  try {
    await getEmailProvider().send({
      to: params.to,
      subject: params.subject,
      html: params.html,
      text: params.text,
    });
  } catch (err) {
    logger.error("Failed to send OTP email", {
      otpId: params.otpId,
      recipientMasked: maskEmail(params.to),
      error: err instanceof Error ? err.message : "Unknown email error",
    });
    const now = new Date();
    await db.otp.update({
      where: { id: params.otpId },
      data: { consumedAt: now, resendAvailableAt: now },
    });
    throw new AppError(
      502,
      "EMAIL_SEND_FAILED",
      "Could not send the email, please try again.",
    );
  }
}

export async function sendOtpForPurpose(
  input: SendOtpInput,
  ctx: RequestContext,
): Promise<{ ok: true; message: string; cooldownSeconds: number }> {
  const email = normalizeEmail(input.email);

  await enforceRateLimit({
    scope: "otp_send_ip",
    key: ctx.ipHash,
    maxRequests: 200,
    windowSeconds: 600,
  });
  await enforceRateLimit({
    scope: "otp_send_email",
    key: email,
    maxRequests: 5,
    windowSeconds: 600,
  });

  if (input.purpose === OtpPurpose.PASSWORD_RESET) {
    const user = await db.user.findUnique({
      where: { email },
      select: { id: true, isActive: true },
    });

    // Uniform response prevents email enumeration on forgot-password.
    if (!user || !user.isActive) {
      return {
        ok: true,
        message: GENERIC_RESET_SENT_MESSAGE,
        cooldownSeconds: OTP_RESEND_COOLDOWN_SECONDS,
      };
    }

    const challenge = await createOtpChallenge({
      email,
      purpose: input.purpose,
      userId: user.id,
      ipHash: ctx.ipHash,
    });
    const rendered = renderOtpEmail({
      purposeLabel: "Password Reset Code",
      code: challenge.code,
      expiresMinutes: OTP_EXPIRY_MINUTES,
    });
    await sendOtpEmailOrReleaseChallenge({
      otpId: challenge.otpId,
      to: email,
      subject: "NavaSrushti'27 — Password reset verification code",
      html: rendered.html,
      text: rendered.text,
    });

    return {
      ok: true,
      message: GENERIC_RESET_SENT_MESSAGE,
      cooldownSeconds: OTP_RESEND_COOLDOWN_SECONDS,
    };
  }

  if (input.purpose === OtpPurpose.LOGIN_OTP) {
    let user = await db.user.findUnique({
      where: { email },
      select: { id: true, role: true, isActive: true },
    });

    // If a non-lead team member was registered before user provisioning,
    // lazily provision their passwordless STUDENT account on OTP request.
    if (!user) {
      const existingMember = await db.teamMember.findFirst({
        where: { email },
        select: { id: true },
      });
      if (existingMember) {
        await db.user.createMany({
          data: [{ email, passwordHash: null, role: UserRole.STUDENT, isActive: true }],
          skipDuplicates: true,
        });
        user = await db.user.findUnique({
          where: { email },
          select: { id: true, role: true, isActive: true },
        });
      }
    }

    // Uniform response prevents email enumeration; only active STUDENT
    // accounts can sign in with OTP (admin & volunteer accounts use password).
    if (!user || !user.isActive || user.role !== UserRole.STUDENT) {
      return {
        ok: true,
        message: GENERIC_LOGIN_OTP_SENT_MESSAGE,
        cooldownSeconds: OTP_RESEND_COOLDOWN_SECONDS,
      };
    }

    const challenge = await createOtpChallenge({
      email,
      purpose: input.purpose,
      userId: user.id,
      ipHash: ctx.ipHash,
    });
    const rendered = renderOtpEmail({
      purposeLabel: "Login Verification Code",
      code: challenge.code,
      expiresMinutes: OTP_EXPIRY_MINUTES,
    });
    await sendOtpEmailOrReleaseChallenge({
      otpId: challenge.otpId,
      to: email,
      subject: "NavaSrushti'27 — Your login verification code",
      html: rendered.html,
      text: rendered.text,
    });

    return {
      ok: true,
      message: GENERIC_LOGIN_OTP_SENT_MESSAGE,
      cooldownSeconds: OTP_RESEND_COOLDOWN_SECONDS,
    };
  }

  // LEAD_EMAIL_VERIFY (used during team registration)
  const challenge = await createOtpChallenge({
    email,
    purpose: input.purpose,
    userId: null,
    ipHash: ctx.ipHash,
  });
  const rendered = renderOtpEmail({
    purposeLabel: "Team-Lead Email Verification",
    code: challenge.code,
    expiresMinutes: OTP_EXPIRY_MINUTES,
  });
  await sendOtpEmailOrReleaseChallenge({
    otpId: challenge.otpId,
    to: email,
    subject: "NavaSrushti'27 — Verify your team-lead email",
    html: rendered.html,
    text: rendered.text,
  });

  return {
    ok: true,
    message: "A 6-digit verification code has been sent to the team-lead email.",
    cooldownSeconds: OTP_RESEND_COOLDOWN_SECONDS,
  };
}

export async function verifyOtpForPurpose(
  input: VerifyOtpInput,
  ctx: RequestContext,
): Promise<{ ok: true; verificationToken: string; expiresAt: string }> {
  const email = normalizeEmail(input.email);

  await enforceRateLimit({
    scope: "otp_verify_ip",
    key: ctx.ipHash,
    maxRequests: 200,
    windowSeconds: 600,
  });
  await enforceRateLimit({
    scope: "otp_verify_email",
    key: email,
    maxRequests: 10,
    windowSeconds: 600,
  });

  const result = await verifyOtpChallenge({
    email,
    purpose: input.purpose,
    code: input.code,
  });

  return {
    ok: true,
    verificationToken: result.verificationToken,
    expiresAt: result.expiresAt.toISOString(),
  };
}

export async function loginWithPassword(
  input: LoginInput,
  ctx: RequestContext,
): Promise<{
  rawSessionToken: string;
  expiresAt: Date;
  user: { id: string; email: string; role: UserRole };
}> {
  const email = normalizeEmail(input.email);

  await enforceRateLimit({
    scope: "login_ip",
    key: ctx.ipHash,
    maxRequests: 20,
    windowSeconds: 300,
  });
  await enforceRateLimit({
    scope: "login_email",
    key: email,
    maxRequests: 10,
    windowSeconds: 300,
  });

  const user = await db.user.findUnique({
    where: { email },
    select: { id: true, email: true, passwordHash: true, role: true, isActive: true },
  });

  if (!user || !user.passwordHash || !user.isActive) {
    await verifyDummyPassword(input.password);
    throw new AppError(401, "INVALID_CREDENTIALS", GENERIC_LOGIN_ERROR);
  }

  const valid = await verifyPassword(input.password, user.passwordHash);
  if (!valid) {
    throw new AppError(401, "INVALID_CREDENTIALS", GENERIC_LOGIN_ERROR);
  }

  const session = await createRotatedSession({
    userId: user.id,
    previousRawToken: ctx.previousRawSessionToken,
    ipHash: ctx.ipHash,
    userAgent: ctx.userAgent,
  });

  await db.auditLog.create({
    data: {
      actorUserId: user.id,
      actorRole: user.role,
      action: "AUTH_LOGIN_PASSWORD",
      targetType: "User",
      targetId: user.id,
      ip: ctx.ip,
      userAgent: ctx.userAgent?.slice(0, 512),
      requestId: ctx.requestId,
    },
  });

  return {
    rawSessionToken: session.rawToken,
    expiresAt: session.expiresAt,
    user: { id: user.id, email: user.email, role: user.role },
  };
}

export async function loginWithOtp(
  input: LoginOtpInput,
  ctx: RequestContext,
): Promise<{
  rawSessionToken: string;
  expiresAt: Date;
  user: { id: string; email: string; role: UserRole };
}> {
  const email = normalizeEmail(input.email);

  await enforceRateLimit({
    scope: "login_ip",
    key: ctx.ipHash,
    maxRequests: 20,
    windowSeconds: 300,
  });
  await enforceRateLimit({
    scope: "login_email",
    key: email,
    maxRequests: 10,
    windowSeconds: 300,
  });

  const user = await db.user.findUnique({
    where: { email },
    select: { id: true, email: true, role: true, isActive: true, emailVerifiedAt: true },
  });

  if (!user || !user.isActive || user.role !== UserRole.STUDENT) {
    throw new AppError(401, "INVALID_OTP", "The verification code is invalid or expired.");
  }

  await verifyAndConsumeOtpCode({
    email,
    purpose: OtpPurpose.LOGIN_OTP,
    code: input.code,
  });

  if (!user.emailVerifiedAt) {
    await db.user.update({
      where: { id: user.id },
      data: { emailVerifiedAt: new Date() },
    });
  }

  const session = await createRotatedSession({
    userId: user.id,
    previousRawToken: ctx.previousRawSessionToken,
    ipHash: ctx.ipHash,
    userAgent: ctx.userAgent,
  });

  await db.auditLog.create({
    data: {
      actorUserId: user.id,
      actorRole: user.role,
      action: "AUTH_LOGIN_OTP",
      targetType: "User",
      targetId: user.id,
      ip: ctx.ip,
      userAgent: ctx.userAgent?.slice(0, 512),
      requestId: ctx.requestId,
    },
  });

  return {
    rawSessionToken: session.rawToken,
    expiresAt: session.expiresAt,
    user: { id: user.id, email: user.email, role: user.role },
  };
}

export async function logoutSession(rawToken: string | null): Promise<void> {
  await revokeSessionByRawToken(rawToken);
}

export async function resetPasswordWithOtp(
  input: ResetPasswordInput,
  ctx: RequestContext,
): Promise<{ ok: true; message: string }> {
  const email = normalizeEmail(input.email);

  await enforceRateLimit({
    scope: "pwd_reset_ip",
    key: ctx.ipHash,
    maxRequests: 10,
    windowSeconds: 600,
  });

  const newHash = await hashPassword(input.newPassword);

  const userId = await db.$transaction(async (tx) => {
    await consumeVerifiedOtpGrant(tx, {
      verificationToken: input.verificationToken,
      expectedPurpose: OtpPurpose.PASSWORD_RESET,
      expectedEmail: email,
    });

    const user = await tx.user.findUnique({
      where: { email },
      select: { id: true, isActive: true },
    });

    if (!user || !user.isActive) {
      throw new AppError(400, "INVALID_VERIFICATION", "Verification token is invalid or expired.");
    }

    await tx.user.update({
      where: { id: user.id },
      data: { passwordHash: newHash },
    });

    await tx.auditLog.create({
      data: {
        actorUserId: user.id,
        action: "AUTH_PASSWORD_RESET",
        targetType: "User",
        targetId: user.id,
        ip: ctx.ip,
        userAgent: ctx.userAgent?.slice(0, 512),
        requestId: ctx.requestId,
      },
    });

    return user.id;
  });

  // Revoke all existing sessions so stolen cookies cannot survive a reset.
  await revokeAllUserSessions(userId);

  return { ok: true, message: "Your password has been updated. Please sign in again." };
}

export const GOOGLE_OAUTH_COOKIE_NAME = "ns27_google_oauth";

export function startGoogleOAuth(): { authorizationUrl: string; signedCookieValue: string } {
  const state = generateOpaqueToken(24);
  const codeVerifier = generateOpaqueToken(32);
  const codeChallenge = crypto.createHash("sha256").update(codeVerifier).digest("base64url");

  const payload = Buffer.from(JSON.stringify({ state, codeVerifier, exp: Date.now() + 600_000 }), "utf8").toString(
    "base64url",
  );
  const sig = hmacSha256Hex(getEnv().SESSION_SECRET, `google-oauth:${payload}`);
  const signedCookieValue = `${payload}.${sig}`;

  const authorizationUrl = getGoogleOAuthProvider().buildAuthorizationUrl({
    state,
    codeChallenge,
  });

  return { authorizationUrl, signedCookieValue };
}

export async function completeGoogleOAuth(params: {
  code: string;
  state: string;
  signedCookieValue: string | null;
  ctx: RequestContext;
}): Promise<
  | { outcome: "NOT_REGISTERED"; redirectTo: string }
  | {
      outcome: "AUTHENTICATED";
      rawSessionToken: string;
      expiresAt: Date;
      user: { id: string; email: string; role: UserRole };
      redirectTo: string;
    }
> {
  if (!params.signedCookieValue) {
    throw new AppError(400, "GOOGLE_STATE_MISSING", "Google sign-in session expired. Please try again.");
  }

  const parts = params.signedCookieValue.split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    throw new AppError(400, "GOOGLE_STATE_INVALID", "Google sign-in state is invalid.");
  }
  const expectedSig = hmacSha256Hex(getEnv().SESSION_SECRET, `google-oauth:${parts[0]}`);
  if (!timingSafeEqualStrings(parts[1], expectedSig)) {
    throw new AppError(400, "GOOGLE_STATE_INVALID", "Google sign-in state is invalid.");
  }

  const cookieData = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8")) as {
    state: string;
    codeVerifier: string;
    exp: number;
  };

  if (cookieData.exp <= Date.now() || !timingSafeEqualStrings(cookieData.state, params.state)) {
    throw new AppError(400, "GOOGLE_STATE_MISMATCH", "Google sign-in verification failed.");
  }

  const profile = await getGoogleOAuthProvider().exchangeCode({
    code: params.code,
    codeVerifier: cookieData.codeVerifier,
  });

  if (!profile.emailVerified) {
    throw new AppError(401, "GOOGLE_EMAIL_UNVERIFIED", "Your Google email must be verified to sign in.");
  }

  const email = normalizeEmail(profile.email);
  const existingUser = await db.user.findUnique({
    where: { email },
    select: { id: true, email: true, role: true, isActive: true, googleSub: true },
  });

  // SPEC: Continue with Google only for an already registered email; otherwise show Register.
  if (!existingUser) {
    return { outcome: "NOT_REGISTERED", redirectTo: "/auth/register?reason=not_registered" };
  }

  if (!existingUser.isActive) {
    throw new AppError(403, "ACCOUNT_DISABLED", "This account is currently disabled.");
  }

  if (existingUser.googleSub && existingUser.googleSub !== profile.sub) {
    throw new AppError(401, "GOOGLE_SUB_MISMATCH", "Google account does not match the linked account.");
  }

  if (!existingUser.googleSub) {
    await db.user.update({
      where: { id: existingUser.id },
      data: { googleSub: profile.sub },
    });
  }

  const session = await createRotatedSession({
    userId: existingUser.id,
    previousRawToken: params.ctx.previousRawSessionToken,
    ipHash: params.ctx.ipHash,
    userAgent: params.ctx.userAgent,
  });

  await db.auditLog.create({
    data: {
      actorUserId: existingUser.id,
      actorRole: existingUser.role,
      action: "AUTH_LOGIN_GOOGLE",
      targetType: "User",
      targetId: existingUser.id,
      ip: params.ctx.ip,
      userAgent: params.ctx.userAgent?.slice(0, 512),
      requestId: params.ctx.requestId,
    },
  });

  const redirectTo = await resolveDefaultRedirectForUser(existingUser.id, existingUser.role);

  return {
    outcome: "AUTHENTICATED",
    rawSessionToken: session.rawToken,
    expiresAt: session.expiresAt,
    user: { id: existingUser.id, email: existingUser.email, role: existingUser.role },
    redirectTo,
  };
}

export async function resolveDefaultRedirectForUser(
  userId: string,
  role: UserRole,
): Promise<string> {
  if (role === UserRole.SUPER_ADMIN) return "/admin";
  if (role === UserRole.VOLUNTEER || role === UserRole.ORGANISER) return "/desk";

  const user = await db.user.findUnique({
    where: { id: userId },
    select: { email: true },
  });
  const normalizedEmail = user ? normalizeEmail(user.email) : "";

  const teams = await db.team.findMany({
    where: {
      OR: [
        { leaderUserId: userId },
        ...(normalizedEmail ? [{ members: { some: { email: normalizedEmail } } }] : []),
      ],
    },
    include: { event: { select: { slug: true, displayOrder: true } } },
    orderBy: { createdAt: "desc" },
  });
  const first = teams[0];
  if (first?.event.slug === "podcast") return "/dashboard/podcast";
  if (first?.event.slug === "ideathon") return "/dashboard/ideathon";
  if (first?.event.slug === "hackathon") return "/dashboard/hackathon";
  return "/auth/register";
}

export async function withdrawUserConsent(
  session: AuthSession,
  channel: "WHATSAPP" | "EMAIL",
  purpose: "PAYMENT_REMINDERS" | "EVENT_UPDATES",
): Promise<{ withdrawnCount: number }> {
  const now = new Date();
  const memberIds = await db.teamMember.findMany({
    where: {
      team: { leaderUserId: session.userId },
      email: session.email,
    },
    select: { id: true },
  });

  const res = await db.consent.updateMany({
    where: {
      withdrawnAt: null,
      channel,
      purpose,
      OR: [
        { userId: session.userId },
        ...(memberIds.length > 0 ? [{ teamMemberId: { in: memberIds.map((m) => m.id) } }] : []),
      ],
    },
    data: { withdrawnAt: now },
  });

  return { withdrawnCount: res.count };
}
