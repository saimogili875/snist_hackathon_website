import { NotificationChannel } from "@prisma/client";
import { deferOutOfQuietHours, getIstParts, isDeadlineDayIst, isQuietHoursIst } from "@/lib/time";

export const MAX_WHATSAPP_PER_DAY = 2;
export const MAX_EMAIL_PER_DAY = 1;

export type ReminderSlot =
  | "REMINDER_REG"
  | "REMINDER_6H"
  | "REMINDER_24H"
  | "REMINDER_DAILY"
  | "REMINDER_T_MINUS_6H"
  | "REMINDER_T_MINUS_1H";

export type SendTimingDecision =
  | { action: "SEND_NOW" }
  | { action: "DEFER"; sendAt: Date }
  | { action: "DROP_EXPIRED"; reason: string };

/**
 * Evaluates IST quiet hours (22:00–08:00) and drops messages that become pointless
 * once deferred past the event registration deadline.
 */
export function evaluateQuietHoursAndExpiry(params: {
  now: Date;
  deadline: Date;
  isPaymentReminder: boolean;
}): SendTimingDecision {
  if (params.isPaymentReminder && params.now.getTime() >= params.deadline.getTime()) {
    return { action: "DROP_EXPIRED", reason: "PAST_REGISTRATION_DEADLINE" };
  }

  if (!isQuietHoursIst(params.now)) {
    return { action: "SEND_NOW" };
  }

  const deferred = deferOutOfQuietHours(params.now, 5);
  if (params.isPaymentReminder && deferred.getTime() >= params.deadline.getTime()) {
    return {
      action: "DROP_EXPIRED",
      reason: "QUIET_HOURS_DEFER_PAST_DEADLINE",
    };
  }

  return { action: "DEFER", sendAt: deferred };
}

/**
 * Daily cap rule: max 2 WhatsApp and 1 email per person per IST day,
 * EXCEPT deadline day. The cap wins over the schedule.
 */
export function isUnderDailyCap(params: {
  channel: NotificationChannel;
  sentCountTodayIst: number;
  now: Date;
  deadline: Date;
}): boolean {
  if (isDeadlineDayIst(params.now, params.deadline)) {
    return true;
  }
  const limit =
    params.channel === NotificationChannel.WHATSAPP
      ? MAX_WHATSAPP_PER_DAY
      : MAX_EMAIL_PER_DAY;
  return params.sentCountTodayIst < limit;
}

/**
 * Computes which automated payment reminder slot (if any) is currently due
 * for an unpaid team. Returns a deterministic dedupeKey per (team, channel, slot, istDate).
 */
export function computeDueReminderSlot(params: {
  registeredAt: Date;
  deadline: Date;
  now: Date;
}): { slot: ReminderSlot; dateKey: string } | null {
  const nowMs = params.now.getTime();
  const regMs = params.registeredAt.getTime();
  const deadlineMs = params.deadline.getTime();

  if (nowMs >= deadlineMs) return null;

  const remainingMs = deadlineMs - nowMs;
  const elapsedMs = nowMs - regMs;
  const dateKey = getIstParts(params.now).dateKey;

  const HOUR = 60 * 60 * 1000;

  if (remainingMs <= 1 * HOUR) {
    return { slot: "REMINDER_T_MINUS_1H", dateKey };
  }
  if (remainingMs <= 6 * HOUR) {
    return { slot: "REMINDER_T_MINUS_6H", dateKey };
  }
  if (elapsedMs < 6 * HOUR) {
    return { slot: "REMINDER_REG", dateKey: getIstParts(params.registeredAt).dateKey };
  }
  if (elapsedMs >= 6 * HOUR && elapsedMs < 24 * HOUR) {
    return { slot: "REMINDER_6H", dateKey: getIstParts(params.registeredAt).dateKey };
  }
  if (elapsedMs >= 24 * HOUR && elapsedMs < 48 * HOUR) {
    return { slot: "REMINDER_24H", dateKey: getIstParts(params.registeredAt).dateKey };
  }
  return { slot: "REMINDER_DAILY", dateKey };
}

export function buildReminderDedupeKey(params: {
  teamId: string;
  recipientHash: string;
  channel: NotificationChannel;
  slot: ReminderSlot;
  dateKey: string;
}): string {
  const scope =
    params.slot === "REMINDER_DAILY"
      ? `${params.slot}:${params.dateKey}`
      : params.slot;
  return `rem:${params.teamId}:${params.recipientHash.slice(0, 12)}:${params.channel}:${scope}`;
}

export function renderSimpleTemplate(
  template: string,
  variables: Record<string, string>,
): string {
  return template.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_m, key: string) => {
    return variables[key] ?? "";
  });
}
