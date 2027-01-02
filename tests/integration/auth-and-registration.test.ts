import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { OtpPurpose, PrismaClient, TeamStatus } from "@prisma/client";
import crypto from "node:crypto";
import {
  clearMockEmailOutbox,
  getMockEmailOutbox,
  MockEmailProvider,
} from "@/providers/email/mock.provider";
import { setEmailProviderForTest } from "@/providers/email";
import {
  MockGoogleOAuthProvider,
  setGoogleOAuthProviderForTest,
} from "@/providers/google";
import {
  completeGoogleOAuth,
  loginWithPassword,
  resetPasswordWithOtp,
  sendOtpForPurpose,
  startGoogleOAuth,
  verifyOtpForPurpose,
} from "@/modules/auth/service";
import { getSessionFromRawToken } from "@/modules/auth/session";
import { registerTeam } from "@/modules/teams/service";

const dbUrl = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL;
const hasDb = Boolean(dbUrl);

describe.skipIf(!hasDb)("Auth & Team Registration integration (PostgreSQL)", () => {
  const prisma = new PrismaClient({
    datasources: dbUrl ? { db: { url: dbUrl } } : undefined,
  });
  const suffix = crypto.randomBytes(4).toString("hex");
  const leadEmail = `lead-${suffix}@test.local`;
  const m2Email = `m2-${suffix}@test.local`;
  const m3Email = `m3-${suffix}@test.local`;
  const initialPassword = "InitialStrongPassword!27";
  const newPassword = "UpdatedStrongPassword!28";

  const makeCtx = (tag: string, prev?: string | null) => ({
    ip: "127.0.0.1",
    ipHash: `iphash-${suffix}-${tag}`,
    userAgent: "vitest",
    requestId: `req-${suffix}-${tag}`,
    previousRawSessionToken: prev ?? null,
  });

  function extractOtpFromOutbox(to: string): string {
    const msgs = getMockEmailOutbox().filter((m) => m.to === to);
    const latest = msgs[msgs.length - 1];
    const match = latest?.text.match(/\b(\d{6})\b/);
    if (!match?.[1]) throw new Error("OTP not found in mock outbox");
    return match[1];
  }

  beforeAll(() => {
    process.env.ALLOW_MOCK_PROVIDERS = "true";
    setEmailProviderForTest(new MockEmailProvider());
    clearMockEmailOutbox();
  });

  afterAll(async () => {
    setEmailProviderForTest(null);
    setGoogleOAuthProviderForTest(null);
    await prisma.team.deleteMany({ where: { name: { contains: suffix } } });
    await prisma.otp.deleteMany({ where: { email: leadEmail } });
    try {
      await prisma.user.deleteMany({ where: { email: leadEmail } });
    } catch {
      // Users referenced by append-only audit_logs cannot be deleted (ON DELETE SET NULL trigger).
    }
    await prisma.$disconnect();
  });

  it("enforces OTP lockout after 5 wrong attempts and resend cooldown", async () => {
    const email = `lock-${suffix}@test.local`;
    await sendOtpForPurpose({ email, purpose: OtpPurpose.LEAD_EMAIL_VERIFY }, makeCtx("lock1"));

    // Immediate resend hits 90s cooldown with retryAfterSeconds
    await expect(
      sendOtpForPurpose({ email, purpose: OtpPurpose.LEAD_EMAIL_VERIFY }, makeCtx("lock2")),
    ).rejects.toMatchObject({
      code: "OTP_COOLDOWN",
      retryAfterSeconds: expect.any(Number),
    });

    const realCode = extractOtpFromOutbox(email);
    const wrongCode = realCode === "000000" ? "111111" : "000000";

    for (let i = 0; i < 5; i++) {
      await expect(
        verifyOtpForPurpose(
          { email, purpose: OtpPurpose.LEAD_EMAIL_VERIFY, code: wrongCode },
          makeCtx(`lockv${i}`),
        ),
      ).rejects.toMatchObject({ code: "INVALID_OTP" });
    }

    // Even the real code fails on 6th attempt
    await expect(
      verifyOtpForPurpose(
        { email, purpose: OtpPurpose.LEAD_EMAIL_VERIFY, code: realCode },
        makeCtx("lockv6"),
      ),
    ).rejects.toMatchObject({ code: "INVALID_OTP" });

    await prisma.otp.deleteMany({ where: { email } });
  });

  it("registers Hackathon team as INCOMPLETE, blocks unauth second-event, and allows signed-in Ideathon without overwriting password", async () => {
    await sendOtpForPurpose({ email: leadEmail, purpose: OtpPurpose.LEAD_EMAIL_VERIFY }, makeCtx("reg1"));
    const hkOtp = extractOtpFromOutbox(leadEmail);
    const { verificationToken: hkToken } = await verifyOtpForPurpose(
      { email: leadEmail, purpose: OtpPurpose.LEAD_EMAIL_VERIFY, code: hkOtp },
      makeCtx("reg1v"),
    );

    const reg1 = await registerTeam(
      {
        eventSlug: "hackathon",
        teamName: `HK-Root-${suffix}`,
        password: initialPassword,
        verificationToken: hkToken,
        privacyConsent: true,
        whatsappOptIn: true,
        emailUpdatesOptIn: true,
        members: [
          { name: "Lead", email: leadEmail, phone: "+919441714975", college: "SNIST", academicYear: "3", rollNumber: "R1", isLead: true },
          { name: "M2", email: m2Email, phone: "+919876543210", college: "SNIST", academicYear: "3", rollNumber: "R2", isLead: false },
        ],
      },
      null,
      makeCtx("reg1save"),
    );

    expect(reg1.team.status).toBe(TeamStatus.INCOMPLETE);
    expect(reg1.team.code).toMatch(/^NS27-HK-\d{4}$/);
    expect(reg1.session).toBeDefined();

    // Unauthenticated second-event registration must fail with SIGN_IN_REQUIRED
    await prisma.otp.updateMany({
      where: { email: leadEmail, purpose: OtpPurpose.LEAD_EMAIL_VERIFY },
      data: { resendAvailableAt: new Date(Date.now() - 1000) },
    });
    await sendOtpForPurpose({ email: leadEmail, purpose: OtpPurpose.LEAD_EMAIL_VERIFY }, makeCtx("reg2"));
    const idOtp = extractOtpFromOutbox(leadEmail);
    const { verificationToken: idToken } = await verifyOtpForPurpose(
      { email: leadEmail, purpose: OtpPurpose.LEAD_EMAIL_VERIFY, code: idOtp },
      makeCtx("reg2v"),
    );

    await expect(
      registerTeam(
        {
          eventSlug: "ideathon",
          teamName: `ID-Root-${suffix}`,
          password: "AttackerOverwritePassword!99",
          verificationToken: idToken,
          privacyConsent: true,
          whatsappOptIn: false,
          emailUpdatesOptIn: true,
          members: [
            { name: "Lead", email: leadEmail, phone: "+919441714975", college: "SNIST", academicYear: "3", rollNumber: "24311A0501", isLead: true },
            { name: "M3", email: m3Email, phone: "+919876543211", college: "SNIST", academicYear: "3", rollNumber: "24311A0503", isLead: false },
          ],
        },
        null,
        makeCtx("reg2evil"),
      ),
    ).rejects.toMatchObject({ code: "SIGN_IN_REQUIRED" });

    // Signed-in session succeeds for Ideathon and NEVER overwrites password
    const activeSession = await getSessionFromRawToken(reg1.session!.rawToken);
    const reg2 = await registerTeam(
      {
        eventSlug: "ideathon",
        teamName: `ID-Root-${suffix}`,
        password: "ShouldBeIgnoredPassword!99",
        verificationToken: idToken,
        privacyConsent: true,
        whatsappOptIn: false,
        emailUpdatesOptIn: true,
        members: [
          { name: "Lead", email: leadEmail, phone: "+919441714975", college: "SNIST", academicYear: "3", rollNumber: "24311A0501", isLead: true },
          { name: "M3", email: m3Email, phone: "+919876543211", college: "SNIST", academicYear: "3", rollNumber: "24311A0503", isLead: false },
        ],
      },
      activeSession,
      makeCtx("reg2ok"),
    );

    expect(reg2.team.code).toMatch(/^NS27-ID-\d{4}$/);

    // Original password still works & rotates session
    const loginRes = await loginWithPassword(
      { email: leadEmail, password: initialPassword },
      makeCtx("login1", reg1.session!.rawToken),
    );
    expect(await getSessionFromRawToken(reg1.session!.rawToken)).toBeNull(); // Old session rotated/revoked
    expect(await getSessionFromRawToken(loginRes.rawSessionToken)).not.toBeNull();

    // Non-enumerating forgot password
    const unknownReset = await sendOtpForPurpose(
      { email: `unknown-${suffix}@test.local`, purpose: OtpPurpose.PASSWORD_RESET },
      makeCtx("fp-unknown"),
    );
    const knownReset = await sendOtpForPurpose(
      { email: leadEmail, purpose: OtpPurpose.PASSWORD_RESET },
      makeCtx("fp-known"),
    );
    expect(unknownReset.message).toBe(knownReset.message);

    // Reset password revokes all existing sessions
    const resetCode = extractOtpFromOutbox(leadEmail);
    const { verificationToken: resetGrant } = await verifyOtpForPurpose(
      { email: leadEmail, purpose: OtpPurpose.PASSWORD_RESET, code: resetCode },
      makeCtx("fp-v"),
    );
    await resetPasswordWithOtp(
      { email: leadEmail, verificationToken: resetGrant, newPassword },
      makeCtx("fp-do"),
    );
    expect(await getSessionFromRawToken(loginRes.rawSessionToken)).toBeNull();

    // Google OAuth unregistered redirects to Register; registered authenticates
    const mockGoogle = new MockGoogleOAuthProvider("http://localhost:3000/api/auth/google/callback");
    mockGoogle.registerMockProfile("code_unknown", {
      sub: `sub-u-${suffix}`,
      email: `ghost-${suffix}@test.local`,
      emailVerified: true,
    });
    mockGoogle.registerMockProfile("code_known", {
      sub: `sub-k-${suffix}`,
      email: leadEmail,
      emailVerified: true,
    });
    setGoogleOAuthProviderForTest(mockGoogle);

    const g1 = startGoogleOAuth();
    const g1State = new URL(g1.authorizationUrl).searchParams.get("state")!;
    const g1Res = await completeGoogleOAuth({
      code: "code_unknown",
      state: g1State,
      signedCookieValue: g1.signedCookieValue,
      ctx: makeCtx("g1"),
    });
    expect(g1Res.outcome).toBe("NOT_REGISTERED");

    const g2 = startGoogleOAuth();
    const g2State = new URL(g2.authorizationUrl).searchParams.get("state")!;
    const g2Res = await completeGoogleOAuth({
      code: "code_known",
      state: g2State,
      signedCookieValue: g2.signedCookieValue,
      ctx: makeCtx("g2"),
    });
    expect(g2Res.outcome).toBe("AUTHENTICATED");
  });

  it("allows registration when OTP is verified and form is saved >10m and <15m later", async () => {
    const delayedSuffix = crypto.randomBytes(4).toString("hex");
    const delayedLeadEmail = `delayed-lead-${delayedSuffix}@test.local`;
    const delayedM2Email = `delayed-m2-${delayedSuffix}@test.local`;

    await sendOtpForPurpose(
      { email: delayedLeadEmail, purpose: OtpPurpose.LEAD_EMAIL_VERIFY },
      makeCtx("delay1"),
    );
    const code = extractOtpFromOutbox(delayedLeadEmail);
    const { verificationToken } = await verifyOtpForPurpose(
      { email: delayedLeadEmail, purpose: OtpPurpose.LEAD_EMAIL_VERIFY, code },
      makeCtx("delay1v"),
    );

    // Simulate >10 minutes passing after OTP creation (OTP code itself is past 10m expiry,
    // while the signed verificationToken still has its 15m grant validity).
    await prisma.otp.updateMany({
      where: { email: delayedLeadEmail, purpose: OtpPurpose.LEAD_EMAIL_VERIFY, consumedAt: null },
      data: { expiresAt: new Date(Date.now() - 2 * 60 * 1000) },
    });

    const reg = await registerTeam(
      {
        eventSlug: "hackathon",
        teamName: `DelayedTeam-${delayedSuffix}`,
        password: "Team@27!",
        verificationToken,
        privacyConsent: true,
        whatsappOptIn: false,
        emailUpdatesOptIn: true,
        members: [
          {
            name: "Delayed Lead",
            email: delayedLeadEmail,
            phone: "+919441714975",
            college: "SNIST",
            academicYear: "3",
            rollNumber: "24311A0510",
            isLead: true,
          },
          {
            name: "Delayed M2",
            email: delayedM2Email,
            phone: "+919876543210",
            college: "SNIST",
            academicYear: "3",
            rollNumber: "24311A0511",
            isLead: false,
          },
        ],
      },
      null,
      makeCtx("delay1save"),
    );

    expect(reg.team.name).toBe(`DelayedTeam-${delayedSuffix}`);
    expect(reg.user.email).toBe(delayedLeadEmail);

    await prisma.team.deleteMany({ where: { id: reg.team.id } });
    await prisma.otp.deleteMany({ where: { email: delayedLeadEmail } });
  });

  it("releases OTP and cooldown if email sending fails so user can retry immediately", async () => {
    const failSuffix = crypto.randomBytes(4).toString("hex");
    const failEmail = `mailfail-${failSuffix}@test.local`;

    setEmailProviderForTest({
      async send() {
        throw new Error("Simulated SMTP/Brevo outage");
      },
    });

    await expect(
      sendOtpForPurpose({ email: failEmail, purpose: OtpPurpose.LEAD_EMAIL_VERIFY }, makeCtx("fail1")),
    ).rejects.toMatchObject({
      code: "EMAIL_SEND_FAILED",
      message: "Could not send the email, please try again.",
    });

    const otpRow = await prisma.otp.findFirst({
      where: { email: failEmail, purpose: OtpPurpose.LEAD_EMAIL_VERIFY },
      orderBy: { createdAt: "desc" },
    });
    expect(otpRow?.consumedAt).not.toBeNull();
    expect(otpRow!.resendAvailableAt.getTime()).toBeLessThanOrEqual(Date.now());

    // Restore mock provider and confirm immediate retry succeeds without 90s lockout
    setEmailProviderForTest(new MockEmailProvider());
    const retry = await sendOtpForPurpose(
      { email: failEmail, purpose: OtpPurpose.LEAD_EMAIL_VERIFY },
      makeCtx("fail2"),
    );
    expect(retry.ok).toBe(true);
    expect(retry.cooldownSeconds).toBe(90);

    await prisma.otp.deleteMany({ where: { email: failEmail } });
  });
});
