import { describe, expect, it } from "vitest";
import { NotificationChannel } from "@prisma/client";
import {
  buildReminderDedupeKey,
  computeDueReminderSlot,
  evaluateQuietHoursAndExpiry,
  isUnderDailyCap,
  renderSimpleTemplate,
} from "@/modules/notifications/policy";
import { createConfirmedCampaignSchema } from "@/modules/notifications/schemas";
import { MockWhatsAppProvider } from "@/providers/whatsapp/mock.provider";

describe("notification policy (fake-clock verification)", () => {
  it("defers messages during IST quiet hours (22:00–08:00) and drops pointless post-deadline sends", () => {
    // 2027-02-20 23:30 IST = 18:00Z
    const lateNight = new Date("2027-02-20T18:00:00.000Z");
    const farDeadline = new Date("2027-02-22T18:29:59.000Z");
    const deferred = evaluateQuietHoursAndExpiry({
      now: lateNight,
      deadline: farDeadline,
      isPaymentReminder: true,
    });
    expect(deferred.action).toBe("DEFER");
    if (deferred.action === "DEFER") {
      // 21 Feb 2027 08:05 IST = 02:35Z
      expect(deferred.sendAt.toISOString()).toBe("2027-02-21T02:35:00.000Z");
    }

    // Deadline is 21 Feb 2027 00:00 IST (18:30Z) -> deferring to 08:05 IST is past deadline -> DROP_EXPIRED
    const closeDeadline = new Date("2027-02-20T18:30:00.000Z");
    const dropped = evaluateQuietHoursAndExpiry({
      now: lateNight,
      deadline: closeDeadline,
      isPaymentReminder: true,
    });
    expect(dropped.action).toBe("DROP_EXPIRED");
  });

  it("enforces max 2 WhatsApp / 1 Email per day except deadline day", () => {
    const deadline = new Date("2027-02-22T18:29:59.000Z"); // 22 Feb IST
    const normalDay = new Date("2027-02-20T06:00:00.000Z"); // 20 Feb IST
    const deadlineDay = new Date("2027-02-22T06:00:00.000Z"); // 22 Feb IST

    expect(isUnderDailyCap({ channel: NotificationChannel.WHATSAPP, sentCountTodayIst: 1, now: normalDay, deadline })).toBe(true);
    expect(isUnderDailyCap({ channel: NotificationChannel.WHATSAPP, sentCountTodayIst: 2, now: normalDay, deadline })).toBe(false);
    expect(isUnderDailyCap({ channel: NotificationChannel.EMAIL, sentCountTodayIst: 0, now: normalDay, deadline })).toBe(true);
    expect(isUnderDailyCap({ channel: NotificationChannel.EMAIL, sentCountTodayIst: 1, now: normalDay, deadline })).toBe(false);

    // Override permitted on deadline day
    expect(isUnderDailyCap({ channel: NotificationChannel.WHATSAPP, sentCountTodayIst: 5, now: deadlineDay, deadline })).toBe(true);
    expect(isUnderDailyCap({ channel: NotificationChannel.EMAIL, sentCountTodayIst: 5, now: deadlineDay, deadline })).toBe(true);
  });

  it("computes the full payment reminder schedule: reg, +6h, +24h, daily, -6h, -1h", () => {
    const reg = new Date("2027-02-10T04:30:00.000Z"); // 10 Feb 10:00 IST
    const deadline = new Date("2027-02-22T18:29:59.000Z");

    expect(computeDueReminderSlot({ registeredAt: reg, deadline, now: new Date(reg.getTime() + 5 * 60_000) })?.slot).toBe("REMINDER_REG");
    expect(computeDueReminderSlot({ registeredAt: reg, deadline, now: new Date(reg.getTime() + 6 * 3600_000) })?.slot).toBe("REMINDER_6H");
    expect(computeDueReminderSlot({ registeredAt: reg, deadline, now: new Date(reg.getTime() + 24 * 3600_000) })?.slot).toBe("REMINDER_24H");
    expect(computeDueReminderSlot({ registeredAt: reg, deadline, now: new Date(reg.getTime() + 72 * 3600_000) })?.slot).toBe("REMINDER_DAILY");
    expect(computeDueReminderSlot({ registeredAt: reg, deadline, now: new Date(deadline.getTime() - 5 * 3600_000) })?.slot).toBe("REMINDER_T_MINUS_6H");
    expect(computeDueReminderSlot({ registeredAt: reg, deadline, now: new Date(deadline.getTime() - 30 * 60_000) })?.slot).toBe("REMINDER_T_MINUS_1H");
    expect(computeDueReminderSlot({ registeredAt: reg, deadline, now: new Date(deadline.getTime() + 1000) })).toBeNull();
  });

  it("builds deterministic dedupe keys and renders templates safely", () => {
    const k1 = buildReminderDedupeKey({
      teamId: "t1",
      recipientHash: "abcdef1234567890",
      channel: NotificationChannel.WHATSAPP,
      slot: "REMINDER_6H",
      dateKey: "2027-02-10",
    });
    const k2 = buildReminderDedupeKey({
      teamId: "t1",
      recipientHash: "abcdef1234567890",
      channel: NotificationChannel.WHATSAPP,
      slot: "REMINDER_6H",
      dateKey: "2027-02-11",
    });
    expect(k1).toBe(k2); // +6h reminder fires at most once ever

    expect(renderSimpleTemplate("Hi {{leadName}}, code {{teamCode}}", { leadName: "Asha", teamCode: "NS27-HK-0001" })).toBe(
      "Hi Asha, code NS27-HK-0001",
    );
  });
});

describe("campaign confirmation & WhatsApp webhook HMAC", () => {
  it("refuses unconfirmed campaigns", () => {
    const res = createConfirmedCampaignSchema.safeParse({
      name: "Unpaid ping",
      templateId: "11111111-1111-4111-8111-111111111111",
      channel: "WHATSAPP",
      filter: {},
      confirmed: false,
    });
    expect(res.success).toBe(false);
  });

  it("verifies WhatsApp raw-body X-Hub-Signature-256 strictly", () => {
    const mock = new MockWhatsAppProvider("wa_secret_2027");
    const raw = '{"entry":[]}';
    const sig = mock.signWebhookBody(raw);
    expect(mock.verifyWebhookSignature(raw, sig)).toBe(true);
    expect(mock.verifyWebhookSignature(`${raw} `, sig)).toBe(false);
    expect(mock.verifyWebhookSignature(raw, "sha256=bad")).toBe(false);
  });
});
