import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { OtpPurpose, PrismaClient, TeamStatus, UserRole } from "@prisma/client";
import crypto from "node:crypto";
import { clearMockEmailOutbox, getMockEmailOutbox, MockEmailProvider } from "@/providers/email/mock.provider";
import { setEmailProviderForTest } from "@/providers/email";
import { loginWithOtp, resolveDefaultRedirectForUser, sendOtpForPurpose } from "@/modules/auth/service";
import { getStudentDashboardBySlug } from "@/modules/events/dashboard";
import { loginOtpSchema } from "@/modules/auth/schemas";
import { hashPassword } from "@/lib/crypto";

const dbUrl = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL;
const hasDb = Boolean(dbUrl);

describe.skipIf(!hasDb)("Team-leader LOGIN_OTP authentication (PostgreSQL)", () => {
  const prisma = new PrismaClient({
    datasources: dbUrl ? { db: { url: dbUrl } } : undefined,
  });
  const suffix = crypto.randomBytes(4).toString("hex");
  const studentEmail = `otp-student-${suffix}@test.local`;
  const adminEmail = `otp-admin-${suffix}@test.local`;
  const unregisteredEmail = `otp-unknown-${suffix}@test.local`;
  const ctx = {
    ip: "127.0.0.1",
    ipHash: `iphash-${suffix}`,
    userAgent: "vitest",
    requestId: `req-${suffix}`,
  };

  let studentUserId = "";
  let adminUserId = "";

  beforeAll(async () => {
    setEmailProviderForTest(new MockEmailProvider());
    clearMockEmailOutbox();

    const pwHash = await hashPassword("TestPassword-2027!");
    const student = await prisma.user.create({
      data: {
        email: studentEmail,
        passwordHash: pwHash,
        role: UserRole.STUDENT,
        isActive: true,
        emailVerifiedAt: new Date(),
      },
    });
    studentUserId = student.id;

    const admin = await prisma.user.create({
      data: {
        email: adminEmail,
        passwordHash: pwHash,
        role: UserRole.SUPER_ADMIN,
        isActive: true,
        emailVerifiedAt: new Date(),
      },
    });
    adminUserId = admin.id;
  });

  afterAll(async () => {
    setEmailProviderForTest(null);
    await prisma.otp.deleteMany({
      where: { email: { in: [studentEmail, adminEmail, unregisteredEmail] } },
    });
    await prisma.session.deleteMany({
      where: { userId: { in: [studentUserId, adminUserId].filter(Boolean) } },
    });
    await prisma.$disconnect();
  });

  it("validates 6-digit OTP format", () => {
    expect(loginOtpSchema.safeParse({ email: studentEmail, code: "123456" }).success).toBe(true);
    expect(loginOtpSchema.safeParse({ email: studentEmail, code: "12345" }).success).toBe(false);
    expect(loginOtpSchema.safeParse({ email: studentEmail, code: "abcdef" }).success).toBe(false);
  });

  it("returns uniform response for unregistered and staff emails without sending OTP", async () => {
    const rUnreg = await sendOtpForPurpose(
      { email: unregisteredEmail, purpose: OtpPurpose.LOGIN_OTP },
      ctx,
    );
    const rAdmin = await sendOtpForPurpose(
      { email: adminEmail, purpose: OtpPurpose.LOGIN_OTP },
      ctx,
    );
    const rStudent = await sendOtpForPurpose(
      { email: studentEmail, purpose: OtpPurpose.LOGIN_OTP },
      ctx,
    );

    expect(rUnreg.message).toBe(rStudent.message);
    expect(rAdmin.message).toBe(rStudent.message);
    expect(rUnreg.cooldownSeconds).toBe(90);

    const outbox = getMockEmailOutbox();
    expect(outbox.some((m) => m.to === unregisteredEmail)).toBe(false);
    expect(outbox.some((m) => m.to === adminEmail)).toBe(false);
    const studentMail = outbox.find((m) => m.to === studentEmail);
    expect(studentMail).toBeDefined();

    // Resend cooldown must block immediate second send for the student with retryAfterSeconds
    await expect(
      sendOtpForPurpose({ email: studentEmail, purpose: OtpPurpose.LOGIN_OTP }, ctx),
    ).rejects.toMatchObject({
      code: "OTP_COOLDOWN",
      retryAfterSeconds: expect.any(Number),
    });
  });

  it("enforces 5 max attempts, one-time use, student-only access, and creates a new session", async () => {
    // Extract the 6-digit code sent in the previous test from MockEmailOutbox
    const studentMail = getMockEmailOutbox().find((m) => m.to === studentEmail);
    expect(studentMail).toBeDefined();
    const match = studentMail!.text.match(/\b(\d{6})\b/);
    expect(match).not.toBeNull();
    const code = match![1]!;

    // Wrong code fails without revealing anything
    await expect(
      loginWithOtp({ email: studentEmail, code: code === "000000" ? "111111" : "000000" }, ctx),
    ).rejects.toThrow("The verification code is invalid or expired.");

    // Staff cannot use LOGIN_OTP
    await expect(
      loginWithOtp({ email: adminEmail, code }, ctx),
    ).rejects.toThrow("The verification code is invalid or expired.");

    // Valid code succeeds and creates a server-side session
    const sessionRes = await loginWithOtp({ email: studentEmail, code }, ctx);
    expect(sessionRes.user.id).toBe(studentUserId);
    expect(sessionRes.user.role).toBe(UserRole.STUDENT);
    expect(sessionRes.rawSessionToken.length).toBeGreaterThan(20);

    const sessionCount = await prisma.session.count({ where: { userId: studentUserId } });
    expect(sessionCount).toBe(1);

    // Replay of the same OTP must fail (one-time use)
    await expect(
      loginWithOtp({ email: studentEmail, code }, ctx),
    ).rejects.toThrow("The verification code is invalid or expired.");

    // Exhausting 5 attempts locks the OTP
    const lockedSuffix = crypto.randomBytes(4).toString("hex");
    const lockedEmail = `otp-lock-${lockedSuffix}@test.local`;
    const lockedUser = await prisma.user.create({
      data: { email: lockedEmail, role: UserRole.STUDENT, isActive: true },
    });
    await sendOtpForPurpose(
      { email: lockedEmail, purpose: OtpPurpose.LOGIN_OTP },
      { ...ctx, ipHash: `ip-lock-${lockedSuffix}` },
    );
    const lockMail = getMockEmailOutbox().find((m) => m.to === lockedEmail);
    const realCode = lockMail!.text.match(/\b(\d{6})\b/)![1]!;
    const wrongCode = realCode === "999999" ? "888888" : "999999";

    for (let i = 0; i < 5; i++) {
      await expect(
        loginWithOtp(
          { email: lockedEmail, code: wrongCode },
          { ...ctx, ipHash: `ip-lock-${lockedSuffix}-${i}` },
        ),
      ).rejects.toThrow("The verification code is invalid or expired.");
    }

    // Even the real code must now fail after 5 wrong attempts
    await expect(
      loginWithOtp(
        { email: lockedEmail, code: realCode },
        { ...ctx, ipHash: `ip-lock-${lockedSuffix}-final` },
      ),
    ).rejects.toThrow("The verification code is invalid or expired.");

    await prisma.otp.deleteMany({ where: { email: lockedEmail } });
    try {
      await prisma.user.deleteMany({ where: { id: lockedUser.id } });
    } catch {
      // Users referenced by append-only audit_logs cannot be deleted (ON DELETE SET NULL trigger).
    }
  });

  it("allows non-lead team members to sign in via LOGIN_OTP and view their team dashboard", async () => {
    const memberSuffix = crypto.randomBytes(4).toString("hex");
    const memberEmail = `otp-member-${memberSuffix}@test.local`;
    const event = await prisma.event.findUniqueOrThrow({ where: { slug: "hackathon" } });

    const team = await prisma.team.create({
      data: {
        eventId: event.id,
        leaderUserId: studentUserId,
        code: `NS27-HK-M${memberSuffix}`,
        name: `MemberLoginTeam-${memberSuffix}`,
        status: TeamStatus.INCOMPLETE,
      },
    });
    const member = await prisma.teamMember.create({
      data: {
        teamId: team.id,
        eventId: event.id,
        name: "Teammate One",
        email: memberEmail,
        phoneE164: `+9195${Math.floor(10000000 + Math.random() * 89999999)}`,
        college: "SNIST",
        academicYear: "3",
        rollNumber: `23311A05${memberSuffix.slice(0, 2).toUpperCase()}`,
        isLead: false,
      },
    });

    await sendOtpForPurpose(
      { email: memberEmail, purpose: OtpPurpose.LOGIN_OTP },
      { ...ctx, ipHash: `ip-mem-${memberSuffix}` },
    );
    const mail = getMockEmailOutbox().find((m) => m.to === memberEmail);
    expect(mail).toBeDefined();
    const code = mail!.text.match(/\b(\d{6})\b/)![1]!;

    const loginRes = await loginWithOtp(
      { email: memberEmail, code },
      { ...ctx, ipHash: `ip-mem-verify-${memberSuffix}` },
    );
    expect(loginRes.user.role).toBe(UserRole.STUDENT);

    const redirect = await resolveDefaultRedirectForUser(loginRes.user.id, loginRes.user.role);
    expect(redirect).toBe("/dashboard/hackathon");

    const dashboard = await getStudentDashboardBySlug("hackathon", {
      sessionId: crypto.randomUUID(),
      userId: loginRes.user.id,
      email: loginRes.user.email,
      role: loginRes.user.role,
      csrfSecret: "csrf",
      expiresAt: loginRes.expiresAt,
    });
    expect(dashboard?.team.id).toBe(team.id);

    await prisma.otp.deleteMany({ where: { email: memberEmail } });
    await prisma.session.deleteMany({ where: { userId: loginRes.user.id } });
    await prisma.teamMember.deleteMany({ where: { id: member.id } });
    await prisma.team.deleteMany({ where: { id: team.id } });
  });
});
