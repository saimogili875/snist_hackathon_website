import { afterAll, beforeAll, describe, expect, it } from "vitest";
import crypto from "node:crypto";
import {
  EventType,
  OtpPurpose,
  PaymentSubmissionStatus,
  PrismaClient,
  QrPurpose,
  TeamStatus,
  UserRole,
} from "@prisma/client";
import { createOtpChallenge, verifyOtpChallenge } from "@/modules/auth/otp";
import { reviewUpiPayment, submitUpiPayment } from "@/modules/payments/service";
import { registerTeam } from "@/modules/teams/service";
import type { AuthSession } from "@/modules/auth/session";

const dbUrl = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL;
const hasDb = Boolean(dbUrl);

describe.skipIf(!hasDb)("Podcast & Launch solo registration + Rs 1 payment (PostgreSQL)", () => {
  const prisma = new PrismaClient({
    datasources: dbUrl ? { db: { url: dbUrl } } : undefined,
  });
  const suffix = crypto.randomBytes(4).toString("hex");
  const ctx = { ip: "127.0.0.1", ipHash: `pod-ip-${suffix}` };
  const pngStub = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x01]);

  let podcastEventId = "";
  let originalOpen = false;
  let originalFee = 0;
  const createdTeamIds: string[] = [];
  const createdUserIds: string[] = [];
  const createdOtpIds: string[] = [];

  async function issueVerifiedGrant(email: string): Promise<string> {
    const challenge = await createOtpChallenge({
      email,
      purpose: OtpPurpose.LEAD_EMAIL_VERIFY,
      ipHash: ctx.ipHash,
    });
    createdOtpIds.push(challenge.otpId);
    const verified = await verifyOtpChallenge({
      email,
      purpose: OtpPurpose.LEAD_EMAIL_VERIFY,
      code: challenge.code,
    });
    return verified.verificationToken;
  }

  beforeAll(async () => {
    const ev = await prisma.event.findUniqueOrThrow({ where: { type: EventType.PODCAST } });
    podcastEventId = ev.id;
    originalOpen = ev.registrationOpen;
    originalFee = ev.feePaise;

    // Test DB only: enable podcast registration with Rs 1 (100 paise) fee
    await prisma.event.update({
      where: { id: podcastEventId },
      data: { registrationOpen: true, feePaise: 100 },
    });
  });

  afterAll(async () => {
    await prisma.event.update({
      where: { id: podcastEventId },
      data: { registrationOpen: originalOpen, feePaise: originalFee },
    });
    if (createdTeamIds.length > 0) {
      await prisma.notificationDelivery.deleteMany({ where: { teamId: { in: createdTeamIds } } });
      await prisma.payment.deleteMany({ where: { teamId: { in: createdTeamIds } } });
      await prisma.order.deleteMany({ where: { teamId: { in: createdTeamIds } } });
      await prisma.paymentSubmission.deleteMany({ where: { teamId: { in: createdTeamIds } } });
      await prisma.qrToken.deleteMany({ where: { teamId: { in: createdTeamIds } } });
      await prisma.team.deleteMany({ where: { id: { in: createdTeamIds } } });
    }
    if (createdOtpIds.length > 0) {
      await prisma.otp.deleteMany({ where: { id: { in: createdOtpIds } } });
    }
    if (createdUserIds.length > 0) {
      try {
        await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
      } catch {
        // Users referenced by append-only audit_logs cannot be deleted (ON DELETE SET NULL trigger).
      }
    }
    await prisma.$disconnect();
  });

  it("registers solo student, pays Rs 1, handles failed payment, and blocks duplicate registration", async () => {
    const email1 = `pod1-${suffix}@snist.edu.in`;
    const grant1 = await issueVerifiedGrant(email1);

    // 1. Register alone (no teamName)
    const reg1 = await registerTeam(
      {
        eventSlug: "podcast",
        teamName: "",
        password: "Password@2027",
        verificationToken: grant1,
        members: [
          {
            name: "Solo Student One",
            phone: "+919876543210",
            college: "SNIST",
            academicYear: "3rd Year",
            rollNumber: `23311A05${suffix.slice(0, 2)}`,
            email: email1,
            isLead: true,
          },
        ],
        privacyConsent: true,
        whatsappOptIn: false,
        emailUpdatesOptIn: true,
      },
      null,
      ctx,
    );

    createdTeamIds.push(reg1.team.id);
    createdUserIds.push(reg1.user.id);
    expect(reg1.team.code).toMatch(/^NS27-PC-/);
    expect(reg1.team.feePaise).toBe(100);
    expect(reg1.team.memberCount).toBe(1);
    expect(reg1.team.status).toBe(TeamStatus.INCOMPLETE);

    const session1: AuthSession = {
      sessionId: crypto.randomUUID(),
      userId: reg1.user.id,
      email: reg1.user.email,
      role: UserRole.STUDENT,
      csrfSecret: "csrf",
      expiresAt: new Date(Date.now() + 3600_000),
    };

    // 2. Duplicate registration by same student is blocked
    await prisma.otp.updateMany({
      where: { email: email1, purpose: OtpPurpose.LEAD_EMAIL_VERIFY },
      data: { resendAvailableAt: new Date(Date.now() - 1000) },
    });
    const dupGrant = await issueVerifiedGrant(email1);
    await expect(
      registerTeam(
        {
          eventSlug: "podcast",
          teamName: "",
          verificationToken: dupGrant,
          members: [
            {
              name: "Solo Student One",
              phone: "+919876543210",
              college: "SNIST",
              academicYear: "3rd Year",
              rollNumber: `23311A05${suffix.slice(0, 2)}`,
              email: email1,
              isLead: true,
            },
          ],
          privacyConsent: true,
          whatsappOptIn: false,
          emailUpdatesOptIn: true,
        },
        session1,
        ctx,
      ),
    ).rejects.toMatchObject({ statusCode: 409 });

    // 3. Pay Rs 1 (100 paise) via UPI submission + Super Admin approval
    const adminUser = await prisma.user.create({
      data: { email: `pod-admin-${suffix}@test.local`, role: UserRole.SUPER_ADMIN },
    });
    createdUserIds.push(adminUser.id);
    const adminSession: AuthSession = {
      sessionId: crypto.randomUUID(),
      userId: adminUser.id,
      email: adminUser.email,
      role: UserRole.SUPER_ADMIN,
      csrfSecret: "csrf",
      expiresAt: new Date(Date.now() + 3600_000),
    };

    const utr1 = `71${String(Date.now()).slice(-10)}`;
    const sub1 = await submitUpiPayment({
      teamId: reg1.team.id,
      utr: utr1,
      screenshotBuffer: pngStub,
      session: session1,
      ctx,
    });
    expect(sub1.amountPaise).toBe(100);
    expect(sub1.teamStatus).toBe(TeamStatus.PAYMENT_PENDING);

    await reviewUpiPayment({
      submissionId: sub1.submissionId,
      action: "APPROVE",
      session: adminSession,
      ctx,
    });

    const paidTeam = await prisma.team.findUniqueOrThrow({ where: { id: reg1.team.id } });
    expect(paidTeam.status).toBe(TeamStatus.PAID);
    const foodQr = await prisma.qrToken.findFirst({
      where: { teamId: reg1.team.id, purpose: QrPurpose.FOOD_COUPON, revokedAt: null },
    });
    expect(foodQr).not.toBeNull();

    // 4. Second student registers & payment is rejected -> status returns to INCOMPLETE for retry
    const email2 = `pod2-${suffix}@snist.edu.in`;
    const grant2 = await issueVerifiedGrant(email2);
    const reg2 = await registerTeam(
      {
        eventSlug: "podcast",
        teamName: "",
        password: "Password@2027",
        verificationToken: grant2,
        members: [
          {
            name: "Solo Student Two",
            phone: "+919876543211",
            college: "SNIST",
            academicYear: "2nd Year",
            rollNumber: `24311A05${suffix.slice(0, 2)}`,
            email: email2,
            isLead: true,
          },
        ],
        privacyConsent: true,
        whatsappOptIn: false,
        emailUpdatesOptIn: true,
      },
      null,
      ctx,
    );
    createdTeamIds.push(reg2.team.id);
    createdUserIds.push(reg2.user.id);

    const session2: AuthSession = {
      sessionId: crypto.randomUUID(),
      userId: reg2.user.id,
      email: reg2.user.email,
      role: UserRole.STUDENT,
      csrfSecret: "csrf",
      expiresAt: new Date(Date.now() + 3600_000),
    };
    const utr2 = `72${String(Date.now()).slice(-10)}`;
    const sub2 = await submitUpiPayment({
      teamId: reg2.team.id,
      utr: utr2,
      screenshotBuffer: pngStub,
      session: session2,
      ctx,
    });
    await reviewUpiPayment({
      submissionId: sub2.submissionId,
      action: "REJECT",
      reason: "Invalid transfer reference",
      session: adminSession,
      ctx,
    });

    const failedTeam = await prisma.team.findUniqueOrThrow({ where: { id: reg2.team.id } });
    const rejectedSub = await prisma.paymentSubmission.findUniqueOrThrow({
      where: { id: sub2.submissionId },
    });
    expect(failedTeam.status).toBe(TeamStatus.INCOMPLETE);
    expect(rejectedSub.status).toBe(PaymentSubmissionStatus.REJECTED);
  });
});
