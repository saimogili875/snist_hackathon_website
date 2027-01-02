import {
  DeliveryStatus,
  NotificationChannel,
  Prisma,
  QrPurpose,
  TeamStatus,
} from "@prisma/client";
import { hashPiiForLookup, maskEmail } from "@/lib/crypto";
import { db } from "@/lib/db";
import { getEnv } from "@/lib/env";
import { issueOpaqueQrToken } from "@/modules/checkin/qr-token";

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
