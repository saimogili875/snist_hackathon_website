import {
  DeliveryStatus,
  NotificationChannel,
  OrderStatus,
  PaymentStatus,
  PaymentVerifiedVia,
  Prisma,
  QrPurpose,
  TeamStatus,
} from "@prisma/client";
import { hashPiiForLookup, maskEmail } from "@/lib/crypto";
import { db } from "@/lib/db";
import { getEnv } from "@/lib/env";
import { issueOpaqueQrToken } from "@/modules/checkin/qr-token";
import {
  detectPaymentMismatch,
  resolveOrderStatusAfterFailure,
  resolveTeamStatusAfterCapture,
  resolveTeamStatusAfterFailure,
  resolveTeamStatusAfterRefund,
} from "@/modules/payments/state-machine";

export interface CaptureSettlementInput {
  razorpayOrderId: string;
  razorpayPaymentId: string;
  amountPaise: number;
  currency: string;
  method?: string;
  verifiedVia: PaymentVerifiedVia;
  paidAt?: Date;
}

export function sanitizeCommunityUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  if (/REPLACE_ME_PLACEHOLDER/i.test(trimmed)) return null;
  if (!/^https?:\/\//i.test(trimmed)) return null;
  return trimmed;
}

export function formatAmountInr(amountPaise: number, currency: string): string {
  const upper = currency.toUpperCase();
  const major = amountPaise / 100;
  const formatted =
    amountPaise % 100 === 0
      ? major.toLocaleString("en-IN")
      : major.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return upper === "INR" ? `₹${formatted}` : `${upper} ${formatted}`;
}

/**
 * Shared idempotent helper for confirming a team (paid or free):
 * 1) Issues an active FOOD_COUPON QR token if missing.
 * 2) Queues exactly one PAYMENT_CONFIRMED email to the team leader via dedupeKey `payconf:<teamId>`.
 */
export async function ensureConfirmedTeamArtifacts(
  tx: Prisma.TransactionClient,
  params: {
    teamId: string;
    eventId: string;
    leaderUserId: string;
    teamName: string;
    teamCode: string;
    eventName: string;
    whatsappCommunityUrl: string | null | undefined;
    lead: { id: string; name: string; email: string } | undefined;
    isFree: boolean;
    amountFormatted?: string;
  },
): Promise<void> {
  const existingFoodQr = await tx.qrToken.findFirst({
    where: {
      teamId: params.teamId,
      purpose: QrPurpose.FOOD_COUPON,
      revokedAt: null,
    },
    select: { id: true },
  });
  if (!existingFoodQr) {
    const { qrTokenId, tokenHash } = issueOpaqueQrToken();
    await tx.qrToken.create({
      data: {
        id: qrTokenId,
        teamId: params.teamId,
        eventId: params.eventId,
        purpose: QrPurpose.FOOD_COUPON,
        tokenHash,
      },
    });
  }

  if (params.lead) {
    const communityUrl = sanitizeCommunityUrl(params.whatsappCommunityUrl);
    const recipientHash = hashPiiForLookup(getEnv().PII_HASH_PEPPER, params.lead.email);
    await tx.notificationDelivery.createMany({
      data: [
        {
          teamId: params.teamId,
          teamMemberId: params.lead.id,
          userId: params.leaderUserId,
          channel: NotificationChannel.EMAIL,
          purpose: "PAYMENT_CONFIRMED",
          recipientMasked: maskEmail(params.lead.email),
          recipientHash,
          dedupeKey: `payconf:${params.teamId}`,
          templateName: "payment_confirmation_email",
          payloadJson: {
            leadName: params.lead.name,
            teamName: params.teamName,
            teamCode: params.teamCode,
            eventName: params.eventName,
            ...(params.isFree
              ? { isFree: true }
              : { isFree: false, amountFormatted: params.amountFormatted ?? "" }),
            ...(communityUrl ? { whatsappCommunityUrl: communityUrl } : {}),
          },
          scheduledFor: new Date(),
          status: DeliveryStatus.QUEUED,
        },
      ],
      skipDuplicates: true,
    });
  }
}

/**
 * Idempotently confirms any existing INCOMPLETE or PAYMENT_PENDING teams whose
 * event currently has feePaise <= 0. Never overrides ON_HOLD, REJECTED, or REFUNDED.
 */
export async function confirmExistingFreeTeams(limit = 200): Promise<{
  checked: number;
  confirmed: number;
}> {
  const candidates = await db.team.findMany({
    where: {
      status: { in: [TeamStatus.INCOMPLETE, TeamStatus.PAYMENT_PENDING] },
      event: { feePaise: { lte: 0 } },
    },
    select: { id: true },
    orderBy: { createdAt: "asc" },
    take: limit,
  });

  let confirmed = 0;
  for (const candidate of candidates) {
    const didConfirm = await db.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<Array<{ status: TeamStatus }>>`
        SELECT "status" FROM "teams" WHERE "id" = ${candidate.id}::uuid FOR UPDATE
      `;
      const currentStatus = locked[0]?.status;
      if (currentStatus !== TeamStatus.INCOMPLETE && currentStatus !== TeamStatus.PAYMENT_PENDING) {
        return false;
      }

      const team = await tx.team.findUnique({
        where: { id: candidate.id },
        select: {
          id: true,
          eventId: true,
          leaderUserId: true,
          name: true,
          code: true,
          event: { select: { name: true, feePaise: true, whatsappCommunityUrl: true } },
          members: {
            where: { isLead: true },
            take: 1,
            select: { id: true, name: true, email: true },
          },
        },
      });
      if (!team || team.event.feePaise > 0) return false;

      await tx.team.update({
        where: { id: team.id },
        data: { status: TeamStatus.PAID },
      });

      await ensureConfirmedTeamArtifacts(tx, {
        teamId: team.id,
        eventId: team.eventId,
        leaderUserId: team.leaderUserId,
        teamName: team.name,
        teamCode: team.code,
        eventName: team.event.name,
        whatsappCommunityUrl: team.event.whatsappCommunityUrl,
        lead: team.members[0],
        isFree: true,
      });

      await tx.auditLog.create({
        data: {
          action: "FREE_TEAM_CONFIRMED",
          targetType: "Team",
          targetId: team.id,
          beforeJson: { status: currentStatus },
          afterJson: { status: TeamStatus.PAID, isFree: true, source: "BACKFILL" },
        },
      });

      return true;
    });
    if (didConfirm) confirmed++;
  }

  return { checked: candidates.length, confirmed };
}

export type SettlementOutcome =
  | { outcome: "ORDER_NOT_FOUND" }
  | { outcome: "ALREADY_RECORDED" }
  | { outcome: "CAPTURED"; teamId: string; teamStatus: TeamStatus }
  | { outcome: "MISMATCH"; teamId: string; reason: string };

/**
 * Atomically settles a verified captured payment from either a signature-verified
 * webhook or server-side reconciliation.
 * Never drops duplicate captures or mismatched amounts — records them as MISMATCH
 * for Super Admin review/refund.
 */
export async function settleCapturedPayment(
  input: CaptureSettlementInput,
): Promise<SettlementOutcome> {
  return db.$transaction(async (tx) => {
    const order = await tx.order.findUnique({
      where: { razorpayOrderId: input.razorpayOrderId },
      include: {
        team: {
          select: {
            id: true,
            eventId: true,
            leaderUserId: true,
            status: true,
            code: true,
            name: true,
            event: { select: { name: true, whatsappCommunityUrl: true } },
            members: {
              where: { isLead: true },
              take: 1,
              select: { id: true, name: true, email: true },
            },
          },
        },
      },
    });

    if (!order) return { outcome: "ORDER_NOT_FOUND" as const };

    const existingPayment = await tx.payment.findUnique({
      where: { razorpayPaymentId: input.razorpayPaymentId },
      select: { id: true },
    });
    if (existingPayment) return { outcome: "ALREADY_RECORDED" as const };

    // Lock team row so concurrent webhook + reconciliation serialize cleanly.
    const lockedTeamRows = await tx.$queryRaw<Array<{ status: TeamStatus }>>`
      SELECT "status" FROM "teams" WHERE "id" = ${order.teamId}::uuid FOR UPDATE
    `;
    const currentTeamStatus = lockedTeamRows[0]?.status ?? order.team.status;

    const mismatch = detectPaymentMismatch({
      expectedOrderId: order.razorpayOrderId,
      expectedAmountPaise: order.amountPaise,
      expectedCurrency: order.currency,
      paymentOrderId: input.razorpayOrderId,
      paymentAmountPaise: input.amountPaise,
      paymentCurrency: input.currency,
    });

    const existingCapturedCount = await tx.payment.count({
      where: { teamId: order.teamId, status: PaymentStatus.CAPTURED },
    });

    const finalMismatchReason =
      mismatch ??
      (existingCapturedCount > 0
        ? `DUPLICATE_CAPTURE: team ${order.team.code} already has a captured payment`
        : null);

    const paidAt = input.paidAt ?? new Date();

    if (finalMismatchReason) {
      await tx.payment.create({
        data: {
          orderId: order.id,
          teamId: order.teamId,
          razorpayPaymentId: input.razorpayPaymentId,
          razorpayOrderId: input.razorpayOrderId,
          amountPaise: input.amountPaise,
          currency: input.currency.toUpperCase(),
          method: input.method ?? null,
          status: PaymentStatus.MISMATCH,
          mismatchReason: finalMismatchReason,
          verifiedVia: input.verifiedVia,
          paidAt,
          rawSummaryJson: { verifiedVia: input.verifiedVia, method: input.method ?? null },
        },
      });

      if (order.status !== OrderStatus.PAID) {
        await tx.order.update({
          where: { id: order.id },
          data: { status: OrderStatus.MISMATCH, reconciledAt: new Date() },
        });
      }

      await tx.auditLog.create({
        data: {
          action: "PAYMENT_MISMATCH_FLAGGED",
          targetType: "Order",
          targetId: order.id,
          afterJson: {
            teamId: order.teamId,
            razorpayPaymentId: input.razorpayPaymentId,
            reason: finalMismatchReason,
            verifiedVia: input.verifiedVia,
          },
        },
      });

      return { outcome: "MISMATCH" as const, teamId: order.teamId, reason: finalMismatchReason };
    }

    await tx.payment.create({
      data: {
        orderId: order.id,
        teamId: order.teamId,
        razorpayPaymentId: input.razorpayPaymentId,
        razorpayOrderId: input.razorpayOrderId,
        amountPaise: input.amountPaise,
        currency: input.currency.toUpperCase(),
        method: input.method ?? null,
        status: PaymentStatus.CAPTURED,
        verifiedVia: input.verifiedVia,
        paidAt,
        rawSummaryJson: { verifiedVia: input.verifiedVia, method: input.method ?? null },
      },
    });

    await tx.order.update({
      where: { id: order.id },
      data: { status: OrderStatus.PAID, reconciledAt: new Date() },
    });

    const nextTeamStatus = resolveTeamStatusAfterCapture(currentTeamStatus);
    if (nextTeamStatus !== currentTeamStatus) {
      await tx.team.update({
        where: { id: order.teamId },
        data: { status: nextTeamStatus },
      });
    }

    // Issue FOOD_COUPON QR token & confirmation email once on verified PAID status.
    if (nextTeamStatus === TeamStatus.PAID) {
      await ensureConfirmedTeamArtifacts(tx, {
        teamId: order.teamId,
        eventId: order.team.eventId,
        leaderUserId: order.team.leaderUserId,
        teamName: order.team.name,
        teamCode: order.team.code,
        eventName: order.team.event.name,
        whatsappCommunityUrl: order.team.event.whatsappCommunityUrl,
        lead: order.team.members[0],
        isFree: false,
        amountFormatted: formatAmountInr(input.amountPaise, input.currency),
      });
    }

    await tx.auditLog.create({
      data: {
        action: "PAYMENT_CAPTURED",
        targetType: "Team",
        targetId: order.teamId,
        beforeJson: { status: currentTeamStatus },
        afterJson: {
          status: nextTeamStatus,
          orderId: order.id,
          razorpayPaymentId: input.razorpayPaymentId,
          amountPaise: input.amountPaise,
          verifiedVia: input.verifiedVia,
        },
      },
    });

    return { outcome: "CAPTURED" as const, teamId: order.teamId, teamStatus: nextTeamStatus };
  });
}

/**
 * Settles a failed payment webhook monotonically (never downgrades PAID or admin statuses).
 */
export async function settleFailedPayment(input: {
  razorpayOrderId: string;
  razorpayPaymentId: string;
  amountPaise: number;
  currency: string;
  method?: string;
  verifiedVia: PaymentVerifiedVia;
}): Promise<void> {
  await db.$transaction(async (tx) => {
    const order = await tx.order.findUnique({
      where: { razorpayOrderId: input.razorpayOrderId },
      include: { team: { select: { id: true, status: true } } },
    });
    if (!order) return;

    const existing = await tx.payment.findUnique({
      where: { razorpayPaymentId: input.razorpayPaymentId },
      select: { id: true },
    });
    if (!existing) {
      await tx.payment.create({
        data: {
          orderId: order.id,
          teamId: order.teamId,
          razorpayPaymentId: input.razorpayPaymentId,
          razorpayOrderId: input.razorpayOrderId,
          amountPaise: input.amountPaise,
          currency: input.currency.toUpperCase(),
          method: input.method ?? null,
          status: PaymentStatus.FAILED,
          verifiedVia: input.verifiedVia,
        },
      });
    }

    const nextOrderStatus = resolveOrderStatusAfterFailure(order.status);
    if (nextOrderStatus !== order.status) {
      await tx.order.update({ where: { id: order.id }, data: { status: nextOrderStatus } });
    }

    const nextTeamStatus = resolveTeamStatusAfterFailure(order.team.status);
    if (nextTeamStatus !== order.team.status) {
      await tx.team.update({ where: { id: order.teamId }, data: { status: nextTeamStatus } });
    }
  });
}

export async function settleRefundedPayment(input: {
  razorpayPaymentId: string;
  refundId: string;
  refundAmountPaise: number;
}): Promise<void> {
  await db.$transaction(async (tx) => {
    const payment = await tx.payment.findUnique({
      where: { razorpayPaymentId: input.razorpayPaymentId },
      include: { team: { select: { id: true, status: true } } },
    });
    if (!payment || payment.refundId === input.refundId) return;

    const isFull = input.refundAmountPaise >= payment.amountPaise;
    await tx.payment.update({
      where: { id: payment.id },
      data: {
        status: isFull ? PaymentStatus.REFUNDED : PaymentStatus.PARTIALLY_REFUNDED,
        refundId: input.refundId,
        refundedAt: new Date(),
      },
    });

    if (isFull) {
      const nextStatus = resolveTeamStatusAfterRefund(payment.team.status);
      if (nextStatus !== payment.team.status) {
        await tx.team.update({
          where: { id: payment.teamId },
          data: { status: nextStatus },
        });
      }
    }

    await tx.auditLog.create({
      data: {
        action: isFull ? "PAYMENT_REFUNDED" : "PAYMENT_PARTIALLY_REFUNDED",
        targetType: "Payment",
        targetId: payment.id,
        afterJson: {
          teamId: payment.teamId,
          refundId: input.refundId,
          refundAmountPaise: input.refundAmountPaise,
        },
      },
    });
  });
}
