import { afterAll, beforeAll, describe, expect, it } from "vitest";
import crypto from "node:crypto";
import {
  EventType,
  PaymentSubmissionStatus,
  PrismaClient,
  QrPurpose,
  TeamStatus,
  UserRole,
} from "@prisma/client";
import {
  getPaymentScreenshot,
  getTeamUpiPaymentInfo,
  reviewUpiPayment,
  submitUpiPayment,
} from "@/modules/payments/service";
import { getStudentDashboardBySlug } from "@/modules/events/dashboard";
import { MAX_PAYMENT_SCREENSHOT_BYTES } from "@/modules/payments/upi";
import { lockProblemStatementForTeam } from "@/modules/events/problem-lock";
import { enqueuePaymentReminderTick } from "@/modules/notifications/service";
import type { AuthSession } from "@/modules/auth/session";

const dbUrl = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL;
const hasDb = Boolean(dbUrl);

describe.skipIf(!hasDb)("UPI QR manual payment verification & concurrency (PostgreSQL)", () => {
  const prisma = new PrismaClient({
    datasources: dbUrl ? { db: { url: dbUrl } } : undefined,
  });
  const suffix = crypto.randomBytes(4).toString("hex");
  const ctx = { ip: "127.0.0.1", ipHash: `upi-ip-${suffix}` };
  const validPng = Buffer.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
  ]);

  let eventId = "";
  let originalFeePaise = 0;
  let originalDeadline = new Date();
  let problemId = "";

  const createdTeamIds: string[] = [];
  const createdUserIds: string[] = [];

  function makeSession(userId: string, email: string, role: UserRole): AuthSession {
    return {
      sessionId: crypto.randomUUID(),
      userId,
      email,
      role,
      csrfSecret: "csrf",
      expiresAt: new Date(Date.now() + 3600_000),
    };
  }

  async function createPaidEventTeam(tag: string) {
    const user = await prisma.user.create({
      data: { email: `upi-${tag.toLowerCase()}-${suffix}@test.local`, role: UserRole.STUDENT },
    });
    createdUserIds.push(user.id);
    const team = await prisma.team.create({
      data: {
        eventId,
        leaderUserId: user.id,
        code: `NS27-ID-U${tag}${suffix.slice(0, 3)}`.toUpperCase(),
        name: `UpiTeam-${tag}-${suffix}`,
        status: TeamStatus.INCOMPLETE,
      },
    });
    createdTeamIds.push(team.id);
    await prisma.teamMember.create({
      data: {
        teamId: team.id,
        eventId,
        name: `Lead ${tag}`,
        email: user.email,
        phoneE164: "+919876543210",
        college: "SNIST",
        academicYear: "3rd Year",
        rollNumber: `24311A05${tag}`,
        isLead: true,
      },
    });
    return { user, team, session: makeSession(user.id, user.email, UserRole.STUDENT) };
  }

  beforeAll(async () => {
    const ev = await prisma.event.findUniqueOrThrow({ where: { type: EventType.IDEATHON } });
    eventId = ev.id;
    originalFeePaise = ev.feePaise;
    originalDeadline = ev.registrationDeadline;

    await prisma.event.update({
      where: { id: eventId },
      data: {
        feePaise: 50000,
        registrationDeadline: new Date(Date.now() + 7 * 86_400_000),
      },
    });

    const problem = await prisma.problemStatement.create({
      data: {
        eventId,
        code: `UPI-PS-${suffix}`,
        track: "FinTech",
        title: "UPI Test Track",
        description: "Test problem statement",
        isPublished: true,
      },
    });
    problemId = problem.id;
  });

  afterAll(async () => {
    await prisma.notificationDelivery.deleteMany({ where: { teamId: { in: createdTeamIds } } });
    await prisma.qrToken.deleteMany({ where: { teamId: { in: createdTeamIds } } });
    await prisma.paymentSubmission.deleteMany({ where: { teamId: { in: createdTeamIds } } });
    await prisma.teamMember.deleteMany({ where: { teamId: { in: createdTeamIds } } });
    await prisma.team.deleteMany({ where: { id: { in: createdTeamIds } } });
    await prisma.problemStatement.deleteMany({ where: { id: problemId } });
    try {
      await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
    } catch {
      // Users referenced by append-only audit_logs cannot be deleted (ON DELETE SET NULL trigger).
    }
    await prisma.event.update({
      where: { id: eventId },
      data: { feePaise: originalFeePaise, registrationDeadline: originalDeadline },
    });
    await prisma.$disconnect();
  });

  it("refuses wrong file type, oversize screenshot, and concurrent duplicate UTR", async () => {
    const t1 = await createPaidEventTeam("A");
    const t2 = await createPaidEventTeam("B");

    // Wrong file type
    await expect(
      submitUpiPayment({
        teamId: t1.team.id,
        utr: "810000000001",
        screenshotBuffer: Buffer.from("%PDF-1.4\nfake"),
        session: t1.session,
        ctx,
      }),
    ).rejects.toMatchObject({ code: "INVALID_SCREENSHOT_TYPE" });

    // Oversize file (> 2 MB)
    const oversized = Buffer.concat([validPng, Buffer.alloc(MAX_PAYMENT_SCREENSHOT_BYTES)]);
    await expect(
      submitUpiPayment({
        teamId: t1.team.id,
        utr: "810000000001",
        screenshotBuffer: oversized,
        session: t1.session,
        ctx,
      }),
    ).rejects.toMatchObject({ code: "SCREENSHOT_TOO_LARGE" });

    // Two teams submitting the same UTR at the exact same moment -> only one succeeds
    const sharedUtr = `81${String(Date.now()).slice(-10)}`;
    const results = await Promise.allSettled([
      submitUpiPayment({
        teamId: t1.team.id,
        utr: sharedUtr,
        screenshotBuffer: validPng,
        session: t1.session,
        ctx,
      }),
      submitUpiPayment({
        teamId: t2.team.id,
        utr: sharedUtr,
        screenshotBuffer: validPng,
        session: t2.session,
        ctx,
      }),
    ]);

    const fulfilled = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r) => r.status === "rejected");
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);

    // Other student & volunteer cannot access the uploaded screenshot
    const subId = fulfilled[0]!.value.submissionId;
    const outsider = results[0].status === "fulfilled" ? t2 : t1;
    await expect(
      getPaymentScreenshot({ submissionId: subId, session: outsider.session }),
    ).rejects.toMatchObject({ statusCode: 403 });

    const volUser = await prisma.user.create({
      data: { email: `upi-vol-${suffix}@test.local`, role: UserRole.VOLUNTEER },
    });
    createdUserIds.push(volUser.id);
    await expect(
      getPaymentScreenshot({
        submissionId: subId,
        session: makeSession(volUser.id, volUser.email, UserRole.VOLUNTEER),
      }),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("supports reject -> resubmit, blocks pending reminders/locks, and handles concurrent admin approval idempotently", async () => {
    const t = await createPaidEventTeam("C");
    const admin1 = await prisma.user.create({
      data: { email: `upi-adm1-${suffix}@test.local`, role: UserRole.SUPER_ADMIN },
    });
    const admin2 = await prisma.user.create({
      data: { email: `upi-adm2-${suffix}@test.local`, role: UserRole.SUPER_ADMIN },
    });
    createdUserIds.push(admin1.id, admin2.id);

    const adminSession1 = makeSession(admin1.id, admin1.email, UserRole.SUPER_ADMIN);
    const adminSession2 = makeSession(admin2.id, admin2.email, UserRole.SUPER_ADMIN);

    // Unpaid team cannot lock problem statement
    await expect(
      lockProblemStatementForTeam({
        teamId: t.team.id,
        problemStatementId: problemId,
        session: t.session,
        ctx,
      }),
    ).rejects.toMatchObject({ code: "PAYMENT_REQUIRED" });

    // Before submission: WhatsApp link must NOT be visible
    const beforeInfo = await getTeamUpiPaymentInfo(t.team.id, t.session);
    const beforeDash = await getStudentDashboardBySlug("ideathon", t.session);
    expect(beforeInfo.whatsappCommunityUrl).toBeNull();
    expect(beforeDash?.event.whatsappCommunityUrl).toBeNull();

    // Submit UTR #1
    const utr1 = `82${String(Date.now()).slice(-10)}`;
    const firstSub = await submitUpiPayment({
      teamId: t.team.id,
      utr: utr1,
      screenshotBuffer: validPng,
      session: t.session,
      ctx,
    });
    expect(firstSub.teamStatus).toBe(TeamStatus.PAYMENT_PENDING);

    // After submission (PAYMENT_PENDING): WhatsApp link MUST be visible
    const pendingInfo = await getTeamUpiPaymentInfo(t.team.id, t.session);
    const pendingDash = await getStudentDashboardBySlug("ideathon", t.session);
    expect(pendingInfo.whatsappCommunityUrl).toBeTruthy();
    expect(pendingDash?.event.whatsappCommunityUrl).toBeTruthy();

    // Pending team still cannot lock problem statement
    await expect(
      lockProblemStatementForTeam({
        teamId: t.team.id,
        problemStatementId: problemId,
        session: t.session,
        ctx,
      }),
    ).rejects.toMatchObject({ code: "PAYMENT_REQUIRED" });

    // Pending team receives NO payment reminders
    await enqueuePaymentReminderTick(new Date());
    const pendingReminders = await prisma.notificationDelivery.findMany({
      where: { teamId: t.team.id, purpose: { startsWith: "REMINDER_" } },
    });
    expect(pendingReminders).toHaveLength(0);

    // Admin rejects with reason -> team returns to INCOMPLETE
    const rejectedRes = await reviewUpiPayment({
      submissionId: firstSub.submissionId,
      action: "REJECT",
      reason: "Blurry screenshot",
      session: adminSession1,
      ctx,
    });
    expect(rejectedRes.status).toBe(PaymentSubmissionStatus.REJECTED);
    expect(rejectedRes.teamStatus).toBe(TeamStatus.INCOMPLETE);

    // After rejection (INCOMPLETE): WhatsApp link MUST be hidden again
    const rejectedInfo = await getTeamUpiPaymentInfo(t.team.id, t.session);
    const rejectedDash = await getStudentDashboardBySlug("ideathon", t.session);
    expect(rejectedInfo.whatsappCommunityUrl).toBeNull();
    expect(rejectedDash?.event.whatsappCommunityUrl).toBeNull();

    // Team can resubmit with a new UTR
    const utr2 = `83${String(Date.now()).slice(-10)}`;
    const secondSub = await submitUpiPayment({
      teamId: t.team.id,
      utr: utr2,
      screenshotBuffer: validPng,
      session: t.session,
      ctx,
    });

    // Two admins approving at the exact same moment -> one confirmation, one email
    const [r1, r2] = await Promise.all([
      reviewUpiPayment({
        submissionId: secondSub.submissionId,
        action: "APPROVE",
        session: adminSession1,
        ctx,
      }),
      reviewUpiPayment({
        submissionId: secondSub.submissionId,
        action: "APPROVE",
        session: adminSession2,
        ctx,
      }),
    ]);

    expect([r1.idempotent, r2.idempotent].sort()).toEqual([false, true]);
    const finalTeam = await prisma.team.findUniqueOrThrow({ where: { id: t.team.id } });
    expect(finalTeam.status).toBe(TeamStatus.PAID);

    const confDeliveries = await prisma.notificationDelivery.findMany({
      where: { teamId: t.team.id, purpose: "PAYMENT_CONFIRMED" },
    });
    expect(confDeliveries).toHaveLength(1);

    const foodQr = await prisma.qrToken.findFirst({
      where: { teamId: t.team.id, purpose: QrPurpose.FOOD_COUPON, revokedAt: null },
    });
    expect(foodQr).not.toBeNull();

    // Screenshot persists in PostgreSQL bytea across fresh client reads (redeploy-safe)
    const freshClient = new PrismaClient({
      datasources: dbUrl ? { db: { url: dbUrl } } : undefined,
    });
    try {
      const persisted = await freshClient.paymentScreenshot.findUniqueOrThrow({
        where: { paymentSubmissionId: secondSub.submissionId },
      });
      expect(Buffer.from(persisted.data).equals(validPng)).toBe(true);
    } finally {
      await freshClient.$disconnect();
    }

    // Approved team cannot resubmit
    await expect(
      submitUpiPayment({
        teamId: t.team.id,
        utr: "840000000001",
        screenshotBuffer: validPng,
        session: t.session,
        ctx,
      }),
    ).rejects.toMatchObject({ code: "ALREADY_PAID" });
  });
});
