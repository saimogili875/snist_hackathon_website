import { afterAll, beforeAll, describe, expect, it } from "vitest";
import crypto from "node:crypto";
import {
  DeliveryStatus,
  EventType,
  OtpPurpose,
  PrismaClient,
  QrPurpose,
  TeamStatus,
  UserRole,
} from "@prisma/client";
import { sendOtpForPurpose, verifyOtpForPurpose } from "@/modules/auth/service";
import { registerTeam } from "@/modules/teams/service";
import { confirmExistingFreeTeams } from "@/modules/payments/settlement";
import { submitUpiPayment } from "@/modules/payments/service";
import { getStudentDashboardBySlug } from "@/modules/events/dashboard";
import { lockProblemStatementForTeam } from "@/modules/events/problem-lock";
import {
  dispatchDelivery,
  enqueuePaymentReminderTick,
} from "@/modules/notifications/service";
import {
  clearMockEmailOutbox,
  getMockEmailOutbox,
} from "@/providers/email/mock.provider";
import { setEmailProviderForTest } from "@/providers/email";

const dbUrl = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL;
const hasDb = Boolean(dbUrl);

describe.skipIf(!hasDb)("Free events (feePaise = 0) auto-confirmation & notifications (PostgreSQL)", () => {
  const prisma = new PrismaClient({
    datasources: dbUrl ? { db: { url: dbUrl } } : undefined,
  });

  const suffix = crypto.randomBytes(4).toString("hex");
  const realCommunityUrl = "https://chat.whatsapp.com/FreeEventOfficialGroup27";
  const createdTeamIds: string[] = [];
  let eventId = "";
  let originalFeePaise = 0;
  let originalWhatsappUrl: string | null = null;
  let originalDeadline = new Date();
  let problemId = "";
  const ctx = { ip: "127.0.0.1", ipHash: `free-ip-${suffix}` };

  beforeAll(async () => {
    setEmailProviderForTest(null);
    clearMockEmailOutbox();

    const ev = await prisma.event.findUniqueOrThrow({ where: { type: EventType.HACKATHON } });
    eventId = ev.id;
    originalFeePaise = ev.feePaise;
    originalWhatsappUrl = ev.whatsappCommunityUrl;
    originalDeadline = ev.registrationDeadline;

    await prisma.event.update({
      where: { id: eventId },
      data: {
        feePaise: 0,
        whatsappCommunityUrl: realCommunityUrl,
        registrationDeadline: new Date(Date.now() + 30 * 86_400_000),
      },
    });

    const problem = await prisma.problemStatement.create({
      data: {
        eventId,
        code: `FREE-${suffix}`,
        track: "Open Innovation",
        title: `Free Test Problem ${suffix}`,
        description: "Test problem for free event confirmation.",
        teamLimit: 10,
        isPublished: true,
        displayOrder: 99,
      },
    });
    problemId = problem.id;
  });

  afterAll(async () => {
    await prisma.notificationDelivery.deleteMany({ where: { teamId: { in: createdTeamIds } } });
    await prisma.qrToken.deleteMany({ where: { teamId: { in: createdTeamIds } } });
    await prisma.team.deleteMany({ where: { id: { in: createdTeamIds } } });
    await prisma.problemStatement.deleteMany({ where: { id: problemId } });
    await prisma.event.update({
      where: { id: eventId },
      data: {
        feePaise: originalFeePaise,
        whatsappCommunityUrl: originalWhatsappUrl,
        registrationDeadline: originalDeadline,
      },
    });
    clearMockEmailOutbox();
    await prisma.$disconnect();
  });

  it("confirms free event registration on server, unlocks features, and sends confirmation email once without Paid/amount text", async () => {
    const leadEmail = `freelead-${suffix}@test.local`;
    const memberEmail = `freemem-${suffix}@test.local`;

    await sendOtpForPurpose({ email: leadEmail, purpose: OtpPurpose.LEAD_EMAIL_VERIFY }, ctx);
    const otpMail = getMockEmailOutbox().find((m) => m.to === leadEmail);
    expect(otpMail).toBeDefined();
    const code = otpMail!.text.match(/\b(\d{6})\b/)![1]!;
    const verified = await verifyOtpForPurpose(
      { email: leadEmail, purpose: OtpPurpose.LEAD_EMAIL_VERIFY, code },
      ctx,
    );

    clearMockEmailOutbox();

    const reg = await registerTeam(
      {
        eventSlug: "hackathon",
        teamName: `FreeTeam-${suffix}`,
        password: "StrongFreePassword!27",
        verificationToken: verified.verificationToken,
        privacyConsent: true,
        whatsappOptIn: true,
        emailUpdatesOptIn: true,
        members: [
          {
            name: "Free Lead",
            email: leadEmail,
            phone: "+919876500111",
            college: "SNIST",
            academicYear: "3",
            rollNumber: `FR1${suffix}`,
            isLead: true,
          },
          {
            name: "Free Member",
            email: memberEmail,
            phone: "+919876500222",
            college: "SNIST",
            academicYear: "3",
            rollNumber: `FR2${suffix}`,
            isLead: false,
          },
        ],
      },
      null,
      ctx,
    );
    createdTeamIds.push(reg.team.id);

    expect(reg.team.status).toBe(TeamStatus.PAID);
    expect(reg.team.isFree).toBe(true);
    expect(reg.team.confirmed).toBe(true);
    expect(reg.team.paymentReady).toBe(false);
    expect(reg.team.whatsappCommunityUrl).toBe(realCommunityUrl);

    // FOOD_COUPON QR token issued automatically
    const foodQr = await prisma.qrToken.findFirst({
      where: { teamId: reg.team.id, purpose: QrPurpose.FOOD_COUPON, revokedAt: null },
    });
    expect(foodQr).not.toBeNull();

    // Paid-only dashboard & problem lock features unlocked
    const session = {
      sessionId: crypto.randomUUID(),
      userId: reg.user.id,
      email: reg.user.email,
      role: UserRole.STUDENT,
      csrfSecret: "csrf",
      expiresAt: new Date(Date.now() + 3600_000),
    };
    const dashboard = await getStudentDashboardBySlug("hackathon", session);
    expect(dashboard?.event.whatsappCommunityUrl).toBe(realCommunityUrl);
    expect(dashboard?.qrs.foodCouponToken).toBeTruthy();

    await lockProblemStatementForTeam({ teamId: reg.team.id, problemStatementId: problemId, session, ctx });
    const afterLock = await prisma.team.findUniqueOrThrow({ where: { id: reg.team.id } });
    expect(afterLock.problemStatementId).toBe(problemId);

    // UPI payment submission is rejected for free events
    const pngStub = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
    await expect(
      submitUpiPayment({
        teamId: reg.team.id,
        utr: "900000000001",
        screenshotBuffer: pngStub,
        session,
        ctx,
      }),
    ).rejects.toMatchObject({
      code: "ZERO_FEE_EVENT",
    });

    // Confirmation email queued EXACTLY ONCE with dedupeKey payconf:<teamId>
    const deliveries = await prisma.notificationDelivery.findMany({
      where: { teamId: reg.team.id, purpose: "PAYMENT_CONFIRMED" },
    });
    expect(deliveries).toHaveLength(1);
    expect(deliveries[0]!.dedupeKey).toBe(`payconf:${reg.team.id}`);

    // Dispatching the email includes WhatsApp link and omits Paid/amount text
    const sentStatus = await dispatchDelivery(deliveries[0]!.id);
    expect(sentStatus).toBe(DeliveryStatus.SENT);
    const sentEmail = getMockEmailOutbox().find((m) => m.to === leadEmail);
    expect(sentEmail).toBeDefined();
    expect(sentEmail!.html).toContain(realCommunityUrl);
    expect(sentEmail!.html).not.toMatch(/amount paid|₹0|INR 0|paid|payment/i);
    expect(sentEmail!.text).not.toMatch(/amount paid|₹0|INR 0|paid|payment/i);
  });

  it("backfills existing INCOMPLETE free teams idempotently, skips ON_HOLD/REJECTED, and skips reminders", async () => {
    const u1 = await prisma.user.create({
      data: { email: `freeback-${suffix}@test.local`, role: UserRole.STUDENT },
    });
    const u2 = await prisma.user.create({
      data: { email: `freehold-${suffix}@test.local`, role: UserRole.STUDENT },
    });

    const tInc = await prisma.team.create({
      data: {
        eventId,
        leaderUserId: u1.id,
        code: `NS27-HK-FB${suffix}`,
        name: `FreeBackfill-${suffix}`,
        status: TeamStatus.INCOMPLETE,
      },
    });
    await prisma.teamMember.create({
      data: {
        teamId: tInc.id,
        eventId,
        name: "Backfill Lead",
        email: u1.email,
        phoneE164: "+919876500333",
        college: "SNIST",
        academicYear: "2",
        rollNumber: `FB1${suffix}`,
        isLead: true,
      },
    });

    const tHold = await prisma.team.create({
      data: {
        eventId,
        leaderUserId: u2.id,
        code: `NS27-HK-FH${suffix}`,
        name: `FreeHold-${suffix}`,
        status: TeamStatus.ON_HOLD,
        statusReason: "Admin verification pending",
      },
    });
    createdTeamIds.push(tInc.id, tHold.id);

    // Payment reminder tick ignores free events even when INCOMPLETE
    await enqueuePaymentReminderTick(new Date());
    const remCount = await prisma.notificationDelivery.count({
      where: { teamId: tInc.id, purpose: { startsWith: "REMINDER_" } },
    });
    expect(remCount).toBe(0);

    // Backfill confirms INCOMPLETE team, leaves ON_HOLD alone, queues 1 email
    await confirmExistingFreeTeams(500);
    const tIncAfter = await prisma.team.findUniqueOrThrow({ where: { id: tInc.id } });
    const tHoldAfter = await prisma.team.findUniqueOrThrow({ where: { id: tHold.id } });
    expect(tIncAfter.status).toBe(TeamStatus.PAID);
    expect(tHoldAfter.status).toBe(TeamStatus.ON_HOLD);

    const foodQr = await prisma.qrToken.findFirst({
      where: { teamId: tInc.id, purpose: QrPurpose.FOOD_COUPON, revokedAt: null },
    });
    expect(foodQr).not.toBeNull();

    // Rerunning backfill is completely idempotent (still 1 confirmation email)
    await confirmExistingFreeTeams(500);
    const confDeliveries = await prisma.notificationDelivery.findMany({
      where: { teamId: tInc.id, purpose: "PAYMENT_CONFIRMED" },
    });
    expect(confDeliveries).toHaveLength(1);
    expect(confDeliveries[0]!.dedupeKey).toBe(`payconf:${tInc.id}`);
  });
});
