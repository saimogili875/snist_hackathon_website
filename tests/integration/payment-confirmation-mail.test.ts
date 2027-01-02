import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  DeliveryStatus,
  EventType,
  NotificationChannel,
  PaymentSubmissionStatus,
  PrismaClient,
  TeamStatus,
  UserRole,
} from "@prisma/client";
import crypto from "node:crypto";
import { clearMockEmailOutbox, getMockEmailOutbox, MockEmailProvider } from "@/providers/email/mock.provider";
import { setEmailProviderForTest } from "@/providers/email";
import { reviewUpiPayment } from "@/modules/payments/service";
import { dispatchDelivery } from "@/modules/notifications/service";

const dbUrl = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL;
const hasDb = Boolean(dbUrl);

describe.skipIf(!hasDb)("Payment confirmation email queuing & worker dispatch (PostgreSQL)", () => {
  const prisma = new PrismaClient({
    datasources: dbUrl ? { db: { url: dbUrl } } : undefined,
  });
  const suffix = crypto.randomBytes(4).toString("hex");
  let userId = "";
  let teamId = "";
  let leadMemberId = "";
  let eventId = "";
  let originalCommunityUrl: string | null = null;
  const createdOrderIds: string[] = [];

  beforeAll(async () => {
    setEmailProviderForTest(new MockEmailProvider());
    clearMockEmailOutbox();
    const event = await prisma.event.findUniqueOrThrow({ where: { type: EventType.HACKATHON } });
    eventId = event.id;
    originalCommunityUrl = event.whatsappCommunityUrl;

    // Ensure event has a placeholder URL first to test suppression
    await prisma.event.update({
      where: { id: eventId },
      data: { whatsappCommunityUrl: "https://chat.whatsapp.com/REPLACE_ME_PLACEHOLDER" },
    });

    const user = await prisma.user.create({
      data: { email: `payconf-${suffix}@test.local`, role: UserRole.STUDENT },
    });
    userId = user.id;

    const team = await prisma.team.create({
      data: {
        eventId,
        leaderUserId: userId,
        code: `NS27-HK-C${suffix}`,
        name: `ConfTeam-${suffix}`,
        status: TeamStatus.PAYMENT_PENDING,
      },
    });
    teamId = team.id;

    const lead = await prisma.teamMember.create({
      data: {
        teamId,
        eventId,
        name: "Lead Tester",
        email: `payconf-${suffix}@test.local`,
        phoneE164: `+9198${Math.floor(10000000 + Math.random() * 89999999)}`,
        college: "SNIST",
        academicYear: "3rd Year",
        rollNumber: `23311A05${suffix.slice(0, 2).toUpperCase()}`,
        isLead: true,
      },
    });
    leadMemberId = lead.id;

    await prisma.teamMember.create({
      data: {
        teamId,
        eventId,
        name: "Teammate Two",
        email: `payconf-mate-${suffix}@test.local`,
        phoneE164: `+9197${Math.floor(10000000 + Math.random() * 89999999)}`,
        college: "SNIST",
        academicYear: "3rd Year",
        rollNumber: `23311A05${suffix.slice(2, 4).toUpperCase()}`,
        isLead: false,
      },
    });
  });

  afterAll(async () => {
    setEmailProviderForTest(null);
    await prisma.event.update({
      where: { id: eventId },
      data: { whatsappCommunityUrl: originalCommunityUrl },
    });
    await prisma.notificationDelivery.deleteMany({ where: { teamId } });
    await prisma.payment.deleteMany({ where: { teamId } });
    if (createdOrderIds.length > 0) {
      await prisma.order.deleteMany({ where: { id: { in: createdOrderIds } } });
    }
    await prisma.paymentSubmission.deleteMany({ where: { teamId } });
    await prisma.qrToken.deleteMany({ where: { teamId } });
    await prisma.teamMember.deleteMany({ where: { teamId } });
    await prisma.team.deleteMany({ where: { id: teamId } });
  });

  it("queues payment confirmation once per team, omits placeholder URL, and skips quiet hours & daily cap", async () => {
    const adminUser = await prisma.user.create({
      data: { email: `payconf-admin-${suffix}@test.local`, role: UserRole.SUPER_ADMIN },
    });
    const submission = await prisma.paymentSubmission.create({
      data: {
        teamId,
        eventId,
        amountPaise: 100000,
        utr: String(Math.floor(100000000000 + Math.random() * 899999999999)),
        status: PaymentSubmissionStatus.SUBMITTED,
        submittedById: userId,
      },
    });
    createdOrderIds.push(submission.id);

    const adminSession = {
      sessionId: crypto.randomUUID(),
      userId: adminUser.id,
      email: adminUser.email,
      role: UserRole.SUPER_ADMIN,
      csrfSecret: "csrf",
      expiresAt: new Date(Date.now() + 3600_000),
    };
    const ctx = { ip: "127.0.0.1", ipHash: `payconf-ip-${suffix}` };

    // 1. Approve via Super Admin -> queues PAYMENT_CONFIRMED without placeholder URL
    const s1 = await reviewUpiPayment({
      submissionId: submission.id,
      action: "APPROVE",
      session: adminSession,
      ctx,
    });
    expect(s1.status).toBe(PaymentSubmissionStatus.APPROVED);
    expect(s1.teamStatus).toBe(TeamStatus.PAID);

    // 2. Re-running approval must be idempotent and not duplicate email
    const s2 = await reviewUpiPayment({
      submissionId: submission.id,
      action: "APPROVE",
      session: adminSession,
      ctx,
    });
    expect(s2.idempotent).toBe(true);

    const deliveries = await prisma.notificationDelivery.findMany({
      where: { teamId, purpose: "PAYMENT_CONFIRMED" },
    });
    expect(deliveries).toHaveLength(1);
    const delivery = deliveries[0]!;
    expect(delivery.dedupeKey).toBe(`payconf:${teamId}`);
    expect(delivery.channel).toBe(NotificationChannel.EMAIL);
    expect(delivery.teamMemberId).toBe(leadMemberId);
    const payload = delivery.payloadJson as Record<string, unknown>;
    expect(payload.whatsappCommunityUrl).toBeUndefined();

    // 3. Even if another email was already sent today AND current time is 23:30 IST (quiet hours),
    //    PAYMENT_CONFIRMED must still send immediately.
    const quietIstUtc = new Date("2027-01-10T18:00:00.000Z"); // 23:30 IST
    await prisma.notificationDelivery.create({
      data: {
        teamId,
        teamMemberId: leadMemberId,
        userId,
        channel: NotificationChannel.EMAIL,
        purpose: "CAMPAIGN",
        recipientMasked: delivery.recipientMasked,
        recipientHash: delivery.recipientHash,
        dedupeKey: `prior-cap-${suffix}`,
        templateName: "payment_reminder_email",
        payloadJson: {},
        scheduledFor: quietIstUtc,
        status: DeliveryStatus.SENT,
        sentAt: quietIstUtc,
      },
    });

    const dispatchedStatus = await dispatchDelivery(delivery.id, quietIstUtc);
    expect(dispatchedStatus).toBe(DeliveryStatus.SENT);

    const outbox = getMockEmailOutbox();
    const sentMail = outbox.find((m) => m.dedupeKey === `payconf:${teamId}`);
    expect(sentMail).toBeDefined();
    expect(sentMail!.to).toBe(`payconf-${suffix}@test.local`);
    expect(sentMail!.html).toContain(`ConfTeam-${suffix}`);
    expect(sentMail!.html).toContain(`NS27-HK-C${suffix}`);
    expect(sentMail!.html).toContain("₹1,000");
    expect(sentMail!.html).not.toContain("REPLACE_ME_PLACEHOLDER");
  });
});
