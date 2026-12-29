import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  ConsentChannel,
  ConsentPurpose,
  DeliveryStatus,
  EventType,
  NotificationChannel,
  PrismaClient,
  TeamStatus,
  UserRole,
} from "@prisma/client";
import crypto from "node:crypto";
import { clearMockEmailOutbox, getMockEmailOutbox, MockEmailProvider } from "@/providers/email/mock.provider";
import { setEmailProviderForTest } from "@/providers/email";
import { clearMockWhatsAppOutbox, getMockWhatsAppOutbox } from "@/providers/whatsapp/mock.provider";
import { dispatchDelivery, enqueuePaymentReminderTick } from "@/modules/notifications/service";

const dbUrl = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL;
const hasDb = Boolean(dbUrl);

describe.skipIf(!hasDb)("Stop email payment reminders while keeping WhatsApp & campaigns (PostgreSQL)", () => {
  const prisma = new PrismaClient({
    datasources: dbUrl ? { db: { url: dbUrl } } : undefined,
  });
  const suffix = crypto.randomBytes(4).toString("hex");
  let userId = "";
  let teamId = "";
  let leadMemberId = "";
  let eventId = "";

  beforeAll(async () => {
    setEmailProviderForTest(new MockEmailProvider());
    clearMockEmailOutbox();
    clearMockWhatsAppOutbox();

    const event = await prisma.event.findUniqueOrThrow({ where: { type: EventType.HACKATHON } });
    eventId = event.id;

    const user = await prisma.user.create({
      data: { email: `remstop-${suffix}@test.local`, role: UserRole.STUDENT },
    });
    userId = user.id;

    const team = await prisma.team.create({
      data: {
        eventId,
        leaderUserId: userId,
        code: `NS27-HK-R${suffix}`,
        name: `RemStopTeam-${suffix}`,
        status: TeamStatus.INCOMPLETE,
      },
    });
    teamId = team.id;

    const lead = await prisma.teamMember.create({
      data: {
        teamId,
        eventId,
        name: "Reminder Lead",
        email: `remstop-${suffix}@test.local`,
        phoneE164: `+9196${Math.floor(10000000 + Math.random() * 89999999)}`,
        college: "SNIST",
        academicYear: "3rd Year",
        rollNumber: `23311A05${suffix.slice(0, 2).toUpperCase()}`,
        isLead: true,
      },
    });
    leadMemberId = lead.id;

    await prisma.consent.create({
      data: {
        userId,
        teamMemberId: leadMemberId,
        channel: ConsentChannel.WHATSAPP,
        purpose: ConsentPurpose.PAYMENT_REMINDERS,
        source: "registration",
        policyVersion: "2027-v1",
        grantedAt: new Date(),
      },
    });
  });

  afterAll(async () => {
    setEmailProviderForTest(null);
    if (teamId) {
      await prisma.notificationDelivery.deleteMany({ where: { teamId } });
      await prisma.consent.deleteMany({ where: { teamMemberId: leadMemberId } });
      await prisma.teamMember.deleteMany({ where: { teamId } });
      await prisma.team.deleteMany({ where: { id: teamId } });
    }
    if (userId) {
      await prisma.user.deleteMany({ where: { id: userId } });
    }
    await prisma.$disconnect();
  });

  it("enqueues only WhatsApp reminders, skips queued email reminders, and keeps admin email campaigns active", async () => {
    const activeIstUtc = new Date("2027-01-10T06:00:00.000Z"); // 11:30 IST

    // 1. Tick should only enqueue WHATSAPP for unpaid teams, never EMAIL
    await enqueuePaymentReminderTick(activeIstUtc);
    const createdForTeam = await prisma.notificationDelivery.findMany({ where: { teamId } });
    expect(createdForTeam.some((d) => d.channel === NotificationChannel.EMAIL)).toBe(false);
    const waReminder = createdForTeam.find((d) => d.channel === NotificationChannel.WHATSAPP);
    expect(waReminder).toBeDefined();

    // WhatsApp reminder still sends
    const waStatus = await dispatchDelivery(waReminder!.id, activeIstUtc);
    expect(waStatus).toBe(DeliveryStatus.SENT);
    expect(getMockWhatsAppOutbox().some((m) => m.dedupeKey === waReminder!.dedupeKey)).toBe(true);

    // 2. Pre-existing queued EMAIL reminder must NOT be sent
    const legacyEmailRem = await prisma.notificationDelivery.create({
      data: {
        teamId,
        teamMemberId: leadMemberId,
        userId,
        channel: NotificationChannel.EMAIL,
        purpose: "REMINDER_6H",
        recipientMasked: "re***@test.local",
        recipientHash: `hash-${suffix}`,
        dedupeKey: `legacy-email-rem-${suffix}`,
        templateName: "payment_reminder_email",
        payloadJson: {
          leadName: "Reminder Lead",
          teamName: `RemStopTeam-${suffix}`,
          teamCode: `NS27-HK-R${suffix}`,
          eventName: "36-Hour National Hackathon",
          paymentUrl: "http://localhost:3000/dashboard/hackathon",
        },
        scheduledFor: activeIstUtc,
        status: DeliveryStatus.QUEUED,
      },
    });

    const remEmailStatus = await dispatchDelivery(legacyEmailRem.id, activeIstUtc);
    expect(remEmailStatus).toBe(DeliveryStatus.SKIPPED_OPT_OUT);
    expect(getMockEmailOutbox().some((m) => m.dedupeKey === `legacy-email-rem-${suffix}`)).toBe(false);

    // 3. Admin campaign EMAIL still sends normally
    const campaignEmail = await prisma.notificationDelivery.create({
      data: {
        teamId,
        teamMemberId: leadMemberId,
        userId,
        channel: NotificationChannel.EMAIL,
        purpose: "CAMPAIGN",
        recipientMasked: "re***@test.local",
        recipientHash: `hash-${suffix}`,
        dedupeKey: `camp-email-${suffix}`,
        templateName: "payment_reminder_email",
        payloadJson: {
          leadName: "Reminder Lead",
          teamName: `RemStopTeam-${suffix}`,
          teamCode: `NS27-HK-R${suffix}`,
          eventName: "36-Hour National Hackathon",
          paymentUrl: "http://localhost:3000/dashboard/hackathon",
        },
        scheduledFor: activeIstUtc,
        status: DeliveryStatus.QUEUED,
      },
    });

    const campStatus = await dispatchDelivery(campaignEmail.id, activeIstUtc);
    expect(campStatus).toBe(DeliveryStatus.SENT);
    expect(getMockEmailOutbox().some((m) => m.dedupeKey === `camp-email-${suffix}`)).toBe(true);
  });
});
