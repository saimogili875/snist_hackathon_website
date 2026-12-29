import {
  CampaignChannel,
  CampaignStatus,
  ConsentChannel,
  DeliveryStatus,
  NotificationChannel,
  Prisma,
  TeamStatus,
} from "@prisma/client";
import { db } from "@/lib/db";
import { hashPiiForLookup, maskEmail, maskPhone } from "@/lib/crypto";
import { getEnv } from "@/lib/env";
import { AppError } from "@/lib/errors";
import { getIstDayBoundsUtc } from "@/lib/time";
import { getEmailProvider } from "@/providers/email";
import { renderBrandedEmail, renderPaymentConfirmationEmail } from "@/providers/email/templates/branded";
import { getWhatsAppProvider } from "@/providers/whatsapp";
import type { AuthSession } from "@/modules/auth/session";
import type { RequestContext } from "@/modules/auth/service";
import { writeAuditLog } from "@/modules/admin/audit";
import {
  buildReminderDedupeKey,
  computeDueReminderSlot,
  evaluateQuietHoursAndExpiry,
  isUnderDailyCap,
  renderSimpleTemplate,
} from "@/modules/notifications/policy";
import type { CampaignFilter } from "@/modules/notifications/schemas";

const UNPAID_STATUSES: TeamStatus[] = [TeamStatus.INCOMPLETE, TeamStatus.PAYMENT_PENDING];

function recipientHashFor(value: string): string {
  return hashPiiForLookup(getEnv().PII_HASH_PEPPER, value);
}

async function resolveTargetTeams(filter: CampaignFilter) {
  const where: Prisma.TeamWhereInput = {};
  if (filter.teamIds && filter.teamIds.length > 0) {
    where.id = { in: filter.teamIds };
  }
  if (filter.eventSlug) {
    where.event = { slug: filter.eventSlug };
  }
  if (filter.statuses && filter.statuses.length > 0) {
    where.status = { in: filter.statuses };
  }
  if (filter.track) {
    where.problemStatement = { track: { contains: filter.track, mode: "insensitive" } };
  }
  if (filter.college) {
    where.members = { some: { college: { contains: filter.college, mode: "insensitive" } } };
  }

  return db.team.findMany({
    where,
    include: {
      event: { select: { name: true, slug: true, registrationDeadline: true } },
      members: { where: { isLead: true }, take: 1 },
    },
  });
}

function channelsFromCampaign(ch: CampaignChannel): NotificationChannel[] {
  if (ch === CampaignChannel.BOTH) return [NotificationChannel.EMAIL, NotificationChannel.WHATSAPP];
  return ch === CampaignChannel.WHATSAPP ? [NotificationChannel.WHATSAPP] : [NotificationChannel.EMAIL];
}

export async function previewCampaign(params: {
  templateId: string;
  channel: CampaignChannel;
  filter: CampaignFilter;
}) {
  const template = await db.messageTemplate.findUnique({ where: { id: params.templateId } });
  if (!template) throw new AppError(404, "TEMPLATE_NOT_FOUND", "Message template not found.");

  const teams = await resolveTargetTeams(params.filter);
  const first = teams[0];
  const sampleLead = first?.members[0];
  const sampleVars: Record<string, string> = {
    leadName: sampleLead?.name ?? "Team Lead",
    teamName: first?.name ?? "Sample Team",
    teamCode: first?.code ?? "NS27-HK-0001",
    eventName: first?.event.name ?? "36-Hour National Hackathon",
    paymentUrl: `${getEnv().APP_URL}/dashboard/${first?.event.slug ?? "hackathon"}`,
  };

  return {
    recipientCount: teams.length,
    channels: channelsFromCampaign(params.channel),
    templateName: template.name,
    previewSubject: template.subject ? renderSimpleTemplate(template.subject, sampleVars) : null,
    previewBody: renderSimpleTemplate(template.bodyTemplate, sampleVars),
  };
}

export async function createConfirmedCampaign(params: {
  name: string;
  templateId: string;
  channel: CampaignChannel;
  filter: CampaignFilter;
  session: AuthSession;
  ctx: RequestContext;
}) {
  const template = await db.messageTemplate.findUnique({ where: { id: params.templateId } });
  if (!template || !template.isActive) {
    throw new AppError(404, "TEMPLATE_NOT_FOUND", "Active message template not found.");
  }

  const teams = await resolveTargetTeams(params.filter);
  const channels = channelsFromCampaign(params.channel);
  const now = new Date();

  const campaign = await db.campaign.create({
    data: {
      name: params.name,
      channel: params.channel,
      templateId: template.id,
      filterJson: params.filter as unknown as Prisma.InputJsonValue,
      recipientCountSnapshot: teams.length,
      status: CampaignStatus.QUEUED,
      createdById: params.session.userId,
      confirmedById: params.session.userId,
      confirmedAt: now,
    },
  });

  let queuedCount = 0;
  for (const team of teams) {
    const lead = team.members[0];
    if (!lead) continue;
    for (const channel of channels) {
      const contact = channel === NotificationChannel.WHATSAPP ? lead.phoneE164 : lead.email;
      const rHash = recipientHashFor(contact);
      const dedupeKey = `camp:${campaign.id}:${rHash.slice(0, 16)}:${channel}`;
      try {
        await db.notificationDelivery.create({
          data: {
            campaignId: campaign.id,
            teamId: team.id,
            teamMemberId: lead.id,
            userId: team.leaderUserId,
            channel,
            purpose: "CAMPAIGN",
            recipientMasked: channel === NotificationChannel.WHATSAPP ? maskPhone(contact) : maskEmail(contact),
            recipientHash: rHash,
            dedupeKey,
            templateName: template.name,
            payloadJson: {
              leadName: lead.name,
              teamName: team.name,
              teamCode: team.code,
              eventName: team.event.name,
              paymentUrl: `${getEnv().APP_URL}/dashboard/${team.event.slug}`,
            },
            scheduledFor: now,
            status: DeliveryStatus.QUEUED,
          },
        });
        queuedCount++;
      } catch (err) {
        if (!(err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002")) {
          throw err;
        }
      }
    }
  }

  await writeAuditLog({
    session: params.session,
    action: "ADMIN_CAMPAIGN_CONFIRMED",
    targetType: "Campaign",
    targetId: campaign.id,
    after: { recipientCount: teams.length, queuedDeliveries: queuedCount, channel: params.channel },
    ctx: params.ctx,
  });

  return { campaignId: campaign.id, recipientCount: teams.length, queuedDeliveries: queuedCount };
}

/**
 * Automated payment reminder tick run by the worker process.
 * Creates idempotent notification_deliveries rows via unique dedupe_key.
 */
export async function enqueuePaymentReminderTick(now = new Date()): Promise<{ enqueued: number }> {
  const unpaidTeams = await db.team.findMany({
    where: {
      status: { in: UNPAID_STATUSES },
      event: { feePaise: { gt: 0 } },
    },
    include: {
      event: { select: { name: true, slug: true, registrationDeadline: true } },
      members: { where: { isLead: true }, take: 1 },
    },
  });

  let enqueued = 0;

  for (const team of unpaidTeams) {
    const lead = team.members[0];
    if (!lead) continue;

    const due = computeDueReminderSlot({
      registeredAt: team.createdAt,
      deadline: team.event.registrationDeadline,
      now,
    });
    if (!due) continue;

    // Automated payment reminders are WhatsApp-only; email reminders are disabled.
    const channel = NotificationChannel.WHATSAPP;
    const contact = lead.phoneE164;
    const rHash = recipientHashFor(contact);
    const dedupeKey = buildReminderDedupeKey({
      teamId: team.id,
      recipientHash: rHash,
      channel,
      slot: due.slot,
      dateKey: due.dateKey,
    });

    try {
      await db.notificationDelivery.create({
        data: {
          teamId: team.id,
          teamMemberId: lead.id,
          userId: team.leaderUserId,
          channel,
          purpose: due.slot,
          recipientMasked: maskPhone(contact),
          recipientHash: rHash,
          dedupeKey,
          templateName: "payment_reminder_whatsapp",
          payloadJson: {
            leadName: lead.name,
            teamName: team.name,
            teamCode: team.code,
            eventName: team.event.name,
            paymentUrl: `${getEnv().APP_URL}/dashboard/${team.event.slug}`,
          },
          scheduledFor: now,
          status: DeliveryStatus.QUEUED,
        },
      });
      enqueued++;
    } catch (err) {
      if (!(err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002")) {
        throw err;
      }
    }
  }

  return { enqueued };
}

/**
 * Dispatches one queued/deferred delivery row while re-checking live payment status,
 * live WhatsApp opt-in consent, IST quiet hours, and daily per-recipient caps.
 */
export async function dispatchDelivery(deliveryId: string, now = new Date()): Promise<DeliveryStatus> {
  const delivery = await db.notificationDelivery.findUnique({
    where: { id: deliveryId },
    include: {
      team: { include: { event: { select: { registrationDeadline: true, name: true, slug: true, feePaise: true } } } },
      teamMember: true,
    },
  });
  if (!delivery) return DeliveryStatus.FAILED;
  if (delivery.status !== DeliveryStatus.QUEUED && delivery.status !== DeliveryStatus.DEFERRED_QUIET_HOURS) {
    return delivery.status;
  }

  const isPaymentReminder = delivery.purpose.startsWith("REMINDER_");
  const isPaymentConfirmation = delivery.purpose === "PAYMENT_CONFIRMED";
  const deadline = delivery.team?.event.registrationDeadline ?? new Date(now.getTime() + 86_400_000);

  // 0. Email payment reminders are disabled — never send already-queued ones either.
  if (isPaymentReminder && delivery.channel === NotificationChannel.EMAIL) {
    await db.notificationDelivery.update({
      where: { id: delivery.id },
      data: { status: DeliveryStatus.SKIPPED_OPT_OUT, lastError: "EMAIL_REMINDERS_DISABLED" },
    });
    return DeliveryStatus.SKIPPED_OPT_OUT;
  }

  // 1. Re-check payment status (or free event) immediately before send — stop once confirmed!
  if (
    isPaymentReminder &&
    delivery.team &&
    (!UNPAID_STATUSES.includes(delivery.team.status) || delivery.team.event.feePaise <= 0)
  ) {
    await db.notificationDelivery.update({
      where: { id: delivery.id },
      data: { status: DeliveryStatus.SKIPPED_PAID },
    });
    return DeliveryStatus.SKIPPED_PAID;
  }

  // 2. Check IST quiet hours (22:00–08:00) & drop pointless post-deadline messages.
  //    Payment confirmation emails skip quiet hours.
  if (!isPaymentConfirmation) {
    const timing = evaluateQuietHoursAndExpiry({ now, deadline, isPaymentReminder });
    if (timing.action === "DROP_EXPIRED") {
      await db.notificationDelivery.update({
        where: { id: delivery.id },
        data: { status: DeliveryStatus.SKIPPED_EXPIRED, lastError: timing.reason },
      });
      return DeliveryStatus.SKIPPED_EXPIRED;
    }
    if (timing.action === "DEFER") {
      await db.notificationDelivery.update({
        where: { id: delivery.id },
        data: { status: DeliveryStatus.DEFERRED_QUIET_HOURS, scheduledFor: timing.sendAt },
      });
      return DeliveryStatus.DEFERRED_QUIET_HOURS;
    }
  }

  // 3. Re-check WhatsApp opt-in consent before send.
  if (delivery.channel === NotificationChannel.WHATSAPP && delivery.teamMemberId) {
    const activeConsent = await db.consent.findFirst({
      where: {
        teamMemberId: delivery.teamMemberId,
        channel: ConsentChannel.WHATSAPP,
        withdrawnAt: null,
      },
      select: { id: true },
    });
    if (!activeConsent) {
      await db.notificationDelivery.update({
        where: { id: delivery.id },
        data: { status: DeliveryStatus.SKIPPED_OPT_OUT },
      });
      return DeliveryStatus.SKIPPED_OPT_OUT;
    }
  }

  // 4. Enforce daily per-recipient cap (2 WA / 1 Email except deadline day).
  //    Payment confirmation emails skip the daily cap.
  if (!isPaymentConfirmation) {
    const dayBounds = getIstDayBoundsUtc(now);
    const sentToday = await db.notificationDelivery.count({
      where: {
        recipientHash: delivery.recipientHash,
        channel: delivery.channel,
        status: { in: [DeliveryStatus.SENT, DeliveryStatus.DELIVERED, DeliveryStatus.READ] },
        sentAt: { gte: dayBounds.start, lt: dayBounds.end },
      },
    });
    if (!isUnderDailyCap({ channel: delivery.channel, sentCountTodayIst: sentToday, now, deadline })) {
      await db.notificationDelivery.update({
        where: { id: delivery.id },
        data: { status: DeliveryStatus.SKIPPED_CAP },
      });
      return DeliveryStatus.SKIPPED_CAP;
    }
  }

  // 5. Render template and dispatch through provider interface.
  const vars = (delivery.payloadJson ?? {}) as Record<string, string>;
  const rawPayload = (delivery.payloadJson ?? {}) as Record<string, unknown>;
  const member = delivery.teamMember;
  if (!member) {
    await db.notificationDelivery.update({
      where: { id: delivery.id },
      data: { status: DeliveryStatus.FAILED, lastError: "MISSING_MEMBER" },
    });
    return DeliveryStatus.FAILED;
  }

  if (isPaymentConfirmation && delivery.channel === NotificationChannel.EMAIL) {
    try {
      const rendered = renderPaymentConfirmationEmail({
        leadName: String(rawPayload.leadName ?? member.name),
        teamName: String(rawPayload.teamName ?? ""),
        teamCode: String(rawPayload.teamCode ?? ""),
        eventName: String(rawPayload.eventName ?? ""),
        isFree: rawPayload.isFree === true,
        amountFormatted: typeof rawPayload.amountFormatted === "string" ? rawPayload.amountFormatted : undefined,
        whatsappCommunityUrl: typeof rawPayload.whatsappCommunityUrl === "string" ? rawPayload.whatsappCommunityUrl : null,
      });
      const emailRes = await getEmailProvider().send({
        to: member.email,
        subject: `NavaSrushti'27 — Registration Confirmed (${vars.teamCode ?? ""})`,
        html: rendered.html,
        text: rendered.text,
        dedupeKey: delivery.dedupeKey,
      });
      await db.notificationDelivery.update({
        where: { id: delivery.id },
        data: {
          status: DeliveryStatus.SENT,
          providerMessageId: emailRes.providerMessageId,
          sentAt: now,
          attempts: { increment: 1 },
        },
      });
      return DeliveryStatus.SENT;
    } catch (err) {
      const nextAttempts = delivery.attempts + 1;
      const isDead = nextAttempts >= delivery.maxAttempts;
      await db.notificationDelivery.update({
        where: { id: delivery.id },
        data: {
          status: isDead ? DeliveryStatus.DEAD_LETTER : DeliveryStatus.QUEUED,
          attempts: nextAttempts,
          lastError: err instanceof Error ? err.message.slice(0, 300) : "SEND_FAILED",
          failedAt: isDead ? now : null,
          scheduledFor: new Date(now.getTime() + Math.min(60, 2 ** nextAttempts) * 60_000),
        },
      });
      return isDead ? DeliveryStatus.DEAD_LETTER : DeliveryStatus.QUEUED;
    }
  }

  const template = await db.messageTemplate.findUnique({ where: { name: delivery.templateName } });
  if (!template) {
    await db.notificationDelivery.update({
      where: { id: delivery.id },
      data: { status: DeliveryStatus.FAILED, lastError: "MISSING_TEMPLATE_OR_MEMBER" },
    });
    return DeliveryStatus.FAILED;
  }

  try {
    let providerMessageId: string;
    if (delivery.channel === NotificationChannel.WHATSAPP) {
      const wa = await getWhatsAppProvider().sendTemplate({
        toE164: member.phoneE164,
        templateName: template.providerTemplateName ?? template.name,
        languageCode: template.providerTemplateLang,
        bodyParameters: [
          vars.leadName ?? member.name,
          vars.teamName ?? "",
          vars.teamCode ?? "",
          vars.eventName ?? "",
          vars.paymentUrl ?? "",
        ],
        dedupeKey: delivery.dedupeKey,
      });
      providerMessageId = wa.providerMessageId;
    } else {
      const renderedBody = renderSimpleTemplate(template.bodyTemplate, vars);
      const renderedSubject = renderSimpleTemplate(
        template.subject ?? "NavaSrushti'27 Update",
        vars,
      );
      const branded = renderBrandedEmail({
        title: renderedSubject,
        bodyHtml: `<p style="white-space:pre-line;color:#F2EDE1;">${renderedBody.replace(/</g, "&lt;").replace(/>/g, "&gt;")}</p>`,
        bodyText: renderedBody,
      });
      const emailRes = await getEmailProvider().send({
        to: member.email,
        subject: renderedSubject,
        html: branded.html,
        text: branded.text,
        dedupeKey: delivery.dedupeKey,
      });
      providerMessageId = emailRes.providerMessageId;
    }

    await db.notificationDelivery.update({
      where: { id: delivery.id },
      data: {
        status: DeliveryStatus.SENT,
        providerMessageId,
        sentAt: now,
        attempts: { increment: 1 },
      },
    });
    return DeliveryStatus.SENT;
  } catch (err) {
    const nextAttempts = delivery.attempts + 1;
    const isDead = nextAttempts >= delivery.maxAttempts;
    await db.notificationDelivery.update({
      where: { id: delivery.id },
      data: {
        status: isDead ? DeliveryStatus.DEAD_LETTER : DeliveryStatus.QUEUED,
        attempts: nextAttempts,
        lastError: err instanceof Error ? err.message.slice(0, 300) : "SEND_FAILED",
        failedAt: isDead ? now : null,
        scheduledFor: new Date(now.getTime() + Math.min(60, 2 ** nextAttempts) * 60_000),
      },
    });
    return isDead ? DeliveryStatus.DEAD_LETTER : DeliveryStatus.QUEUED;
  }
}

export async function processDueDeliveries(batchSize = 50, now = new Date()): Promise<{ processed: number }> {
  const due = await db.notificationDelivery.findMany({
    where: {
      status: { in: [DeliveryStatus.QUEUED, DeliveryStatus.DEFERRED_QUIET_HOURS] },
      scheduledFor: { lte: now },
    },
    orderBy: { scheduledFor: "asc" },
    take: batchSize,
    select: { id: true },
  });

  for (const row of due) {
    await dispatchDelivery(row.id, now);
  }
  return { processed: due.length };
}

/**
 * Verifies WhatsApp Cloud API webhook HMAC over raw bytes, updates delivery statuses,
 * and handles STOP opt-out requests.
 */
export async function processWhatsAppWebhook(rawBody: string, signature: string | null) {
  if (!getWhatsAppProvider().verifyWebhookSignature(rawBody, signature ?? "")) {
    throw new AppError(401, "INVALID_WEBHOOK_SIGNATURE", "WhatsApp webhook signature failed.");
  }

  let parsed: {
    entry?: Array<{
      changes?: Array<{
        value?: {
          statuses?: Array<{ id?: string; status?: string }>;
          messages?: Array<{ from?: string; text?: { body?: string } }>;
        };
      }>;
    }>;
  };
  try {
    parsed = JSON.parse(rawBody);
  } catch {
    throw new AppError(400, "INVALID_WEBHOOK_JSON", "Malformed JSON body.");
  }

  for (const entry of parsed.entry ?? []) {
    for (const change of entry.changes ?? []) {
      const value = change.value;
      for (const st of value?.statuses ?? []) {
        if (!st.id || !st.status) continue;
        const nextStatus =
          st.status === "delivered"
            ? DeliveryStatus.DELIVERED
            : st.status === "read"
              ? DeliveryStatus.READ
              : st.status === "failed"
                ? DeliveryStatus.FAILED
                : null;
        if (!nextStatus) continue;

        await db.notificationDelivery.updateMany({
          where: { providerMessageId: st.id },
          data: {
            status: nextStatus,
            ...(nextStatus === DeliveryStatus.DELIVERED ? { deliveredAt: new Date() } : {}),
            ...(nextStatus === DeliveryStatus.FAILED ? { failedAt: new Date() } : {}),
          },
        });
      }

      // Handle STOP opt-out messages immediately.
      for (const msg of value?.messages ?? []) {
        const bodyText = msg.text?.body?.trim().toUpperCase();
        if (bodyText === "STOP" && msg.from) {
          const phoneE164 = msg.from.startsWith("+") ? msg.from : `+${msg.from}`;
          const members = await db.teamMember.findMany({
            where: { phoneE164 },
            select: { id: true },
          });
          if (members.length > 0) {
            await db.consent.updateMany({
              where: {
                teamMemberId: { in: members.map((m) => m.id) },
                channel: ConsentChannel.WHATSAPP,
                withdrawnAt: null,
              },
              data: { withdrawnAt: new Date() },
            });
          }
        }
      }
    }
  }

  return { ok: true };
}
