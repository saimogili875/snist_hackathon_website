import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { OtpPurpose, PrismaClient, UserRole } from "@prisma/client";
import crypto from "node:crypto";
import * as envModule from "@/lib/env";
import { getEmailProvider, resetEmailProviderCache } from "@/providers/email";
import { GmailApiEmailProvider } from "@/providers/email/gmail.provider";
import {
  loginWithOtp,
  resetPasswordWithOtp,
  sendOtpForPurpose,
  verifyOtpForPurpose,
} from "@/modules/auth/service";
import { registerTeam } from "@/modules/teams/service";
import { hashPassword } from "@/lib/crypto";

const dbUrl = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL;
const hasDb = Boolean(dbUrl);

describe.skipIf(!hasDb)("Student OTP flows with EMAIL_PROVIDER=gmail_api (PostgreSQL)", () => {
  const prisma = new PrismaClient({
    datasources: dbUrl ? { db: { url: dbUrl } } : undefined,
  });
  const suffix = crypto.randomBytes(4).toString("hex");
  const leadEmail = `gmail-lead-${suffix}@test.local`;
  const m2Email = `gmail-m2-${suffix}@test.local`;

  const makeCtx = (tag: string) => ({
    ip: "127.0.0.1",
    ipHash: `gmail-ip-${suffix}-${tag}`,
    userAgent: "vitest",
    requestId: `gmail-req-${suffix}-${tag}`,
  });

  const sentPayloads: Array<{ to: string; from: string; text: string }> = [];

  function extractLastOtpFor(recipient: string): string {
    const match = [...sentPayloads].reverse().find((m) => m.to.includes(recipient));
    if (!match) throw new Error(`No Gmail API email captured for ${recipient}`);
    const codeMatch = match.text.match(/\b(\d{6})\b/);
    if (!codeMatch?.[1]) throw new Error("6-digit OTP not found in MIME body");
    return codeMatch[1];
  }

  beforeAll(() => {
    const baseEnv = envModule.getEnv();
    vi.spyOn(envModule, "getEnv").mockReturnValue({
      ...baseEnv,
      EMAIL_PROVIDER: "gmail_api",
      GOOGLE_CLIENT_ID: "test-client-id.apps.googleusercontent.com",
      GOOGLE_CLIENT_SECRET: "test-client-secret",
      GMAIL_REFRESH_TOKEN: "1//test-refresh-token",
      GMAIL_SENDER_EMAIL: "navasrushti@sreenidhi.edu.in",
      EMAIL_FROM: "navasrushti@sreenidhi.edu.in",
      GMAIL_TIMEOUT_MS: 5000,
    });
    resetEmailProviderCache();

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string | URL, init?: RequestInit) => {
        const url = String(input);
        if (url === "https://oauth2.googleapis.com/token") {
          return new Response(
            JSON.stringify({ access_token: "ya29.test-access-token", expires_in: 3600 }),
            { status: 200, headers: { "content-type": "application/json" } },
          );
        }
        if (url === "https://gmail.googleapis.com/gmail/v1/users/me/messages/send") {
          const parsed = JSON.parse(String(init?.body ?? "{}")) as { raw?: string };
          const mime = Buffer.from(parsed.raw ?? "", "base64url").toString("utf8");
          const toLine = mime.match(/^To:\s*(.+)$/m)?.[1] ?? "";
          const fromLine = mime.match(/^From:\s*(.+)$/m)?.[1] ?? "";
          const textPart = mime.split("Content-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n")[1]?.split("\r\n\r\n")[0] ?? "";
          const decodedText = Buffer.from(textPart.trim(), "base64").toString("utf8");
          sentPayloads.push({ to: toLine, from: fromLine, text: decodedText });
          return new Response(JSON.stringify({ id: `gmail-${sentPayloads.length}` }), {
            status: 200,
            headers: { "content-type": "application/json" },
          });
        }
        throw new Error(`Unexpected fetch URL in gmail-api-otp test: ${url}`);
      }),
    );
  });

  afterAll(async () => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    resetEmailProviderCache();
    await prisma.team.deleteMany({ where: { name: { contains: suffix } } });
    await prisma.otp.deleteMany({ where: { email: leadEmail } });
    await prisma.$disconnect();
  });

  it("selects GmailApiEmailProvider and delivers registration OTP, login OTP, password reset, and enforces resend cooldown", async () => {
    expect(getEmailProvider()).toBeInstanceOf(GmailApiEmailProvider);

    // 1. Registration OTP + resend cooldown
    const regSend = await sendOtpForPurpose(
      { email: leadEmail, purpose: OtpPurpose.LEAD_EMAIL_VERIFY },
      makeCtx("reg-send"),
    );
    expect(regSend.cooldownSeconds).toBe(90);

    await expect(
      sendOtpForPurpose({ email: leadEmail, purpose: OtpPurpose.LEAD_EMAIL_VERIFY }, makeCtx("reg-cool")),
    ).rejects.toMatchObject({
      code: "OTP_COOLDOWN",
      retryAfterSeconds: expect.any(Number),
    });

    const regOtp = extractLastOtpFor(leadEmail);
    const regVerify = await verifyOtpForPurpose(
      { email: leadEmail, purpose: OtpPurpose.LEAD_EMAIL_VERIFY, code: regOtp },
      makeCtx("reg-verify"),
    );

    const regRes = await registerTeam(
      {
        eventSlug: "hackathon",
        teamName: `GmailTeam-${suffix}`,
        password: "Team@27!",
        verificationToken: regVerify.verificationToken,
        privacyConsent: true,
        whatsappOptIn: false,
        emailUpdatesOptIn: true,
        members: [
          {
            name: "Lead Gmail",
            email: leadEmail,
            phone: "+919441714975",
            college: "SNIST",
            academicYear: "3",
            rollNumber: "24311A0520",
            isLead: true,
          },
          {
            name: "Member Gmail",
            email: m2Email,
            phone: "+919876543210",
            college: "SNIST",
            academicYear: "3",
            rollNumber: "24311A0521",
            isLead: false,
          },
        ],
      },
      null,
      makeCtx("reg-save"),
    );
    expect(regRes.user.role).toBe(UserRole.STUDENT);

    // 2. Login OTP
    const loginSend = await sendOtpForPurpose(
      { email: leadEmail, purpose: OtpPurpose.LOGIN_OTP },
      makeCtx("login-send"),
    );
    expect(loginSend.cooldownSeconds).toBe(90);
    const loginOtp = extractLastOtpFor(leadEmail);
    const loginSession = await loginWithOtp(
      { email: leadEmail, code: loginOtp },
      makeCtx("login-verify"),
    );
    expect(loginSession.user.email).toBe(leadEmail);

    // 3. Password reset OTP
    const resetSend = await sendOtpForPurpose(
      { email: leadEmail, purpose: OtpPurpose.PASSWORD_RESET },
      makeCtx("reset-send"),
    );
    expect(resetSend.cooldownSeconds).toBe(90);
    const resetOtp = extractLastOtpFor(leadEmail);
    const resetVerify = await verifyOtpForPurpose(
      { email: leadEmail, purpose: OtpPurpose.PASSWORD_RESET, code: resetOtp },
      makeCtx("reset-verify"),
    );
    const resetRes = await resetPasswordWithOtp(
      {
        email: leadEmail,
        verificationToken: resetVerify.verificationToken,
        newPassword: "New@27!",
      },
      makeCtx("reset-do"),
    );
    expect(resetRes.ok).toBe(true);

    // Ensure non-empty hashPassword still works & all 3 emails used navasrushti@sreenidhi.edu.in
    expect(sentPayloads).toHaveLength(3);
    for (const mail of sentPayloads) {
      expect(mail.from).toContain("navasrushti@sreenidhi.edu.in");
    }
    expect(await hashPassword("New@27!")).toBeTruthy();
  });
});
