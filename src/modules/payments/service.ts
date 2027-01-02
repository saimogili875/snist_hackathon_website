import {
  DeliveryStatus,
  NotificationChannel,
  PaymentSubmissionStatus,
  Prisma,
  TeamStatus,
  UserRole,
} from "@prisma/client";
import { hashPiiForLookup, maskEmail, normalizeEmail } from "@/lib/crypto";
import { db } from "@/lib/db";
import { getEnv } from "@/lib/env";
import { AppError } from "@/lib/errors";
import { enforceRateLimit } from "@/lib/rate-limit";
import type { RequestContext } from "@/modules/auth/service";
import type { AuthSession } from "@/modules/auth/session";
import {
  ensureConfirmedTeamArtifacts,
  formatAmountInr,
  sanitizeCommunityUrl,
} from "@/modules/payments/settlement";
import { submitUpiPaymentSchema } from "@/modules/payments/schemas";
import {
  buildUpiFallbackUri,
  buildUpiPaymentUri,
  generateUpiQrDataUrl,
  getUpiConfig,
  validateScreenshotBuffer,
} from "@/modules/payments/upi";

export interface TeamUpiPaymentInfo {
  teamId: string;
  teamCode: string;
  teamName: string;
  leadName: string;
  leadCollege: string;
  teamStatus: TeamStatus;
  eventName: string;
  eventSlug: string;
  amountPaise: number;
  currency: string;
  isFree: boolean;
  vpa: string;
  payeeName: string;
  upiUri: string;
  upiFallbackUri: string;
  qrDataUrl: string;
  fallbackQrDataUrl: string;
  latestSubmission: {
    id: string;
    utr: string | null;
    amountPaise: number;
    status: PaymentSubmissionStatus;
    rejectReason: string | null;
    createdAt: string;
    reviewedAt: string | null;
    screenshotUrl: string;
  } | null;
  whatsappCommunityUrl: string | null;
}

export async function getTeamUpiPaymentInfo(
  teamId: string,
  session: AuthSession,
): Promise<TeamUpiPaymentInfo> {
  const team = await db.team.findUnique({
    where: { id: teamId },
    include: {
      event: true,
      members: { select: { name: true, email: true, college: true, isLead: true } },
      paymentSubmissions: {
        orderBy: { createdAt: "desc" },
        take: 1,
        select: {
          id: true,
          utr: true,
          amountPaise: true,
          status: true,
          rejectReason: true,
          createdAt: true,
          reviewedAt: true,
        },
      },
    },
  });

  if (!team) {
    throw new AppError(404, "TEAM_NOT_FOUND", "Team not found.");
  }

  const email = normalizeEmail(session.email);
  const isMember = team.members.some((m) => normalizeEmail(m.email) === email);
  if (
    session.role !== UserRole.SUPER_ADMIN &&
    team.leaderUserId !== session.userId &&
    !isMember
  ) {
    throw new AppError(403, "FORBIDDEN", "You do not have access to this team.");
  }

  const config = getUpiConfig();
  const isFree = team.event.feePaise <= 0;
  const paymentNote =
    team.event.slug === "hackathon"
      ? "NavaSrushti27 Hackathon Registration"
      : `NavaSrushti27 ${team.event.name} Registration`;
  const upiUri = isFree
    ? ""
    : buildUpiPaymentUri({
        vpa: config.vpa,
        payeeName: config.payeeName,
        amountPaise: team.event.feePaise,
        teamCode: team.code,
        note: paymentNote,
      });
  const upiFallbackUri = isFree
    ? ""
    : buildUpiFallbackUri({
        vpa: config.vpa,
        payeeName: config.payeeName,
        teamCode: team.code,
        note: paymentNote,
      });

  const [qrDataUrl, fallbackQrDataUrl] = isFree
    ? ["", ""]
    : await Promise.all([
        generateUpiQrDataUrl(upiUri),
        generateUpiQrDataUrl(upiFallbackUri),
      ]);

  const latest = team.paymentSubmissions[0] ?? null;
  const lead = team.members.find((m) => m.isLead) ?? team.members[0];

  return {
    teamId: team.id,
    teamCode: team.code,
    teamName: team.name,
    leadName: lead?.name ?? "",
    leadCollege: lead?.college ?? "",
    teamStatus: team.status,
    eventName: team.event.name,
    eventSlug: team.event.slug,
    amountPaise: team.event.feePaise,
    currency: team.event.currency,
    isFree,
    vpa: config.vpa,
    payeeName: config.payeeName,
    upiUri,
    upiFallbackUri,
    qrDataUrl,
    fallbackQrDataUrl,
    latestSubmission: latest
      ? {
          id: latest.id,
          utr: latest.utr,
          amountPaise: latest.amountPaise,
          status: latest.status,
          rejectReason: latest.rejectReason,
          createdAt: latest.createdAt.toISOString(),
          reviewedAt: latest.reviewedAt?.toISOString() ?? null,
          screenshotUrl: `/api/payments/${latest.id}/screenshot`,
        }
      : null,
    whatsappCommunityUrl:
      team.status === TeamStatus.PAID || team.status === TeamStatus.PAYMENT_PENDING
        ? sanitizeCommunityUrl(team.event.whatsappCommunityUrl)
        : null,
  };
}

export async function submitUpiPayment(params: {
  teamId: string;
  utr?: string;
  screenshotBuffer: Buffer;
  session: AuthSession;
  ctx: RequestContext;
}) {
  await enforceRateLimit({
    scope: "upi_payment_submit",
    key: params.session.userId,
    maxRequests: 10,
    windowSeconds: 300,
  });

  const parsed = submitUpiPaymentSchema.parse({ utr: params.utr });
  const screenshot = validateScreenshotBuffer(params.screenshotBuffer);

  try {
    return await db.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<
        Array<{
          id: string;
          event_id: string;
          leader_user_id: string;
          status: TeamStatus;
          code: string;
          name: string;
        }>
      >`
        SELECT "id", "event_id", "leader_user_id", "status", "code", "name"
        FROM "teams"
        WHERE "id" = ${params.teamId}::uuid
        FOR UPDATE
      `;

      const team = locked[0];
      if (!team || team.leader_user_id !== params.session.userId) {
        throw new AppError(404, "TEAM_NOT_FOUND", "Team not found or only team lead can submit payment.");
      }

      const event = await tx.event.findUnique({
        where: { id: team.event_id },
        select: {
          id: true,
          feePaise: true,
          currency: true,
          registrationDeadline: true,
        },
      });
      if (!event) {
        throw new AppError(404, "EVENT_NOT_FOUND", "Event not found.");
      }

      if (event.feePaise <= 0) {
        throw new AppError(400, "ZERO_FEE_EVENT", "This event does not require payment.");
      }
      if (team.status === TeamStatus.PAID) {
        throw new AppError(409, "ALREADY_PAID", "This team is already paid and confirmed.");
      }
      if (team.status === TeamStatus.PAYMENT_PENDING) {
        throw new AppError(
          409,
          "PAYMENT_ALREADY_PENDING",
          "A payment submission is already awaiting verification.",
        );
      }
      if (
        team.status === TeamStatus.ON_HOLD ||
        team.status === TeamStatus.REJECTED ||
        team.status === TeamStatus.REFUNDED
      ) {
        throw new AppError(
          409,
          "PAYMENT_BLOCKED",
          "Payment is currently blocked for this team. Please contact support.",
        );
      }
      if (new Date() > event.registrationDeadline) {
        throw new AppError(
          409,
          "DEADLINE_PASSED",
          "Registration deadline has passed for this event.",
        );
      }

      if (parsed.utr) {
        const duplicateUtr = await tx.paymentSubmission.findFirst({
          where: {
            utr: parsed.utr,
            status: { not: PaymentSubmissionStatus.REJECTED },
          },
          select: { id: true },
        });
        if (duplicateUtr) {
          throw new AppError(
            409,
            "DUPLICATE_UTR",
            "This UTR has already been submitted. Please check your reference number.",
          );
        }
      }

      const submission = await tx.paymentSubmission.create({
        data: {
          teamId: team.id,
          eventId: team.event_id,
          amountPaise: event.feePaise, // Strictly copied from event.feePaise
          utr: parsed.utr ?? null,
          status: PaymentSubmissionStatus.SUBMITTED,
          submittedById: params.session.userId,
          screenshot: {
            create: {
              mimeType: screenshot.mimeType,
              sizeBytes: screenshot.sizeBytes,
              data: new Uint8Array(params.screenshotBuffer),
            },
          },
        },
        select: {
          id: true,
          utr: true,
          amountPaise: true,
          status: true,
          createdAt: true,
        },
      });

      await tx.team.update({
        where: { id: team.id },
        data: {
          previousStatus: team.status,
          status: TeamStatus.PAYMENT_PENDING,
          statusReason: null,
        },
      });

      await tx.auditLog.create({
        data: {
          actorUserId: params.session.userId,
          actorRole: params.session.role,
          action: "UPI_PAYMENT_SUBMITTED",
          targetType: "PaymentSubmission",
          targetId: submission.id,
          afterJson: {
            teamId: team.id,
            teamCode: team.code,
            amountPaise: submission.amountPaise,
            utr: submission.utr,
            sizeBytes: screenshot.sizeBytes,
          },
          ip: params.ctx.ip,
          requestId: params.ctx.requestId,
        },
      });

      return {
        submissionId: submission.id,
        utr: submission.utr,
        amountPaise: submission.amountPaise,
        status: submission.status,
        teamStatus: TeamStatus.PAYMENT_PENDING,
        createdAt: submission.createdAt.toISOString(),
        screenshotUrl: `/api/payments/${submission.id}/screenshot`,
      };
    });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      throw new AppError(
        409,
        "DUPLICATE_PAYMENT_SUBMISSION",
        "This UTR has already been submitted or a pending submission already exists.",
      );
    }
    throw err;
  }
}

export async function reviewUpiPayment(params: {
  submissionId: string;
  action: "APPROVE" | "REJECT";
  reason?: string;
  session: AuthSession;
  ctx: RequestContext;
}) {
  return db.$transaction(async (tx) => {
    const initial = await tx.paymentSubmission.findUnique({
      where: { id: params.submissionId },
      select: { id: true, teamId: true },
    });
    if (!initial) {
      throw new AppError(404, "PAYMENT_SUBMISSION_NOT_FOUND", "Payment submission not found.");
    }

    const lockedTeams = await tx.$queryRaw<
      Array<{
        id: string;
        event_id: string;
        leader_user_id: string;
        status: TeamStatus;
        code: string;
        name: string;
      }>
    >`
      SELECT "id", "event_id", "leader_user_id", "status", "code", "name"
      FROM "teams"
      WHERE "id" = ${initial.teamId}::uuid
      FOR UPDATE
    `;
    const lockedTeam = lockedTeams[0];
    if (!lockedTeam) {
      throw new AppError(404, "TEAM_NOT_FOUND", "Team not found.");
    }

    const submission = await tx.paymentSubmission.findUnique({
      where: { id: params.submissionId },
      include: {
        team: {
          select: {
            event: {
              select: {
                name: true,
                slug: true,
                currency: true,
                whatsappCommunityUrl: true,
              },
            },
            members: {
              where: { isLead: true },
              take: 1,
              select: { id: true, name: true, email: true },
            },
          },
        },
      },
    });
    if (!submission) {
      throw new AppError(404, "PAYMENT_SUBMISSION_NOT_FOUND", "Payment submission not found.");
    }

    // Idempotent repeat review
    if (
      params.action === "APPROVE" &&
      submission.status === PaymentSubmissionStatus.APPROVED
    ) {
      return {
        idempotent: true,
        submissionId: submission.id,
        status: submission.status,
        teamStatus: lockedTeam.status,
      };
    }
    if (
      params.action === "REJECT" &&
      submission.status === PaymentSubmissionStatus.REJECTED
    ) {
      return {
        idempotent: true,
        submissionId: submission.id,
        status: submission.status,
        teamStatus: lockedTeam.status,
      };
    }
    if (submission.status !== PaymentSubmissionStatus.SUBMITTED) {
      throw new AppError(
        409,
        "SUBMISSION_ALREADY_REVIEWED",
        "This payment submission has already been reviewed.",
      );
    }

    const now = new Date();
    const lead = submission.team.members[0];

    if (params.action === "APPROVE") {
      if (lockedTeam.status === TeamStatus.PAID) {
        throw new AppError(409, "ALREADY_PAID", "Team is already marked PAID.");
      }
      if (
        lockedTeam.status === TeamStatus.ON_HOLD ||
        lockedTeam.status === TeamStatus.REJECTED ||
        lockedTeam.status === TeamStatus.REFUNDED
      ) {
        throw new AppError(
          409,
          "TEAM_BLOCKED",
          "Cannot approve payment for a team that is ON_HOLD, REJECTED, or REFUNDED.",
        );
      }

      await tx.paymentSubmission.update({
        where: { id: submission.id },
        data: {
          status: PaymentSubmissionStatus.APPROVED,
          rejectReason: null,
          reviewedById: params.session.userId,
          reviewedAt: now,
        },
      });

      await tx.team.update({
        where: { id: lockedTeam.id },
        data: {
          previousStatus: lockedTeam.status,
          status: TeamStatus.PAID,
          statusReason: null,
        },
      });

      await ensureConfirmedTeamArtifacts(tx, {
        teamId: lockedTeam.id,
        eventId: lockedTeam.event_id,
        leaderUserId: lockedTeam.leader_user_id,
        teamName: lockedTeam.name,
        teamCode: lockedTeam.code,
        eventName: submission.team.event.name,
        whatsappCommunityUrl: submission.team.event.whatsappCommunityUrl,
        lead,
        isFree: false,
        amountFormatted: formatAmountInr(
          submission.amountPaise,
          submission.team.event.currency,
        ),
      });

      await tx.auditLog.create({
        data: {
          actorUserId: params.session.userId,
          actorRole: params.session.role,
          action: "UPI_PAYMENT_APPROVED",
          targetType: "PaymentSubmission",
          targetId: submission.id,
          beforeJson: {
            submissionStatus: submission.status,
            teamStatus: lockedTeam.status,
          },
          afterJson: {
            submissionStatus: PaymentSubmissionStatus.APPROVED,
            teamStatus: TeamStatus.PAID,
            teamId: lockedTeam.id,
            teamCode: lockedTeam.code,
            utr: submission.utr,
            amountPaise: submission.amountPaise,
          },
          ip: params.ctx.ip,
          requestId: params.ctx.requestId,
        },
      });

      return {
        idempotent: false,
        submissionId: submission.id,
        status: PaymentSubmissionStatus.APPROVED,
        teamStatus: TeamStatus.PAID,
      };
    }

    // REJECT
    const trimmedReason = (params.reason ?? "").trim();
    if (trimmedReason.length < 3) {
      throw new AppError(400, "REASON_REQUIRED", "A rejection reason is required.");
    }

    await tx.paymentSubmission.update({
      where: { id: submission.id },
      data: {
        status: PaymentSubmissionStatus.REJECTED,
        rejectReason: trimmedReason,
        reviewedById: params.session.userId,
        reviewedAt: now,
      },
    });

    await tx.team.update({
      where: { id: lockedTeam.id },
      data: {
        previousStatus: lockedTeam.status,
        status: TeamStatus.INCOMPLETE,
        statusReason: trimmedReason,
      },
    });

    if (lead) {
      const recipientHash = hashPiiForLookup(getEnv().PII_HASH_PEPPER, lead.email);
      await tx.notificationDelivery.createMany({
        data: [
          {
            teamId: lockedTeam.id,
            teamMemberId: lead.id,
            userId: lockedTeam.leader_user_id,
            channel: NotificationChannel.EMAIL,
            purpose: "PAYMENT_REJECTED",
            recipientMasked: maskEmail(lead.email),
            recipientHash,
            dedupeKey: `payrej:${submission.id}`,
            templateName: "payment_rejected_email",
            payloadJson: {
              leadName: lead.name,
              teamName: lockedTeam.name,
              teamCode: lockedTeam.code,
              eventName: submission.team.event.name,
              eventSlug: submission.team.event.slug,
              utr: submission.utr ?? "Not provided",
              reason: trimmedReason,
            },
            scheduledFor: now,
            status: DeliveryStatus.QUEUED,
          },
        ],
        skipDuplicates: true,
      });
    }

    await tx.auditLog.create({
      data: {
        actorUserId: params.session.userId,
        actorRole: params.session.role,
        action: "UPI_PAYMENT_REJECTED",
        targetType: "PaymentSubmission",
        targetId: submission.id,
        beforeJson: {
          submissionStatus: submission.status,
          teamStatus: lockedTeam.status,
        },
        afterJson: {
          submissionStatus: PaymentSubmissionStatus.REJECTED,
          teamStatus: TeamStatus.INCOMPLETE,
          teamId: lockedTeam.id,
          teamCode: lockedTeam.code,
          utr: submission.utr,
          reason: trimmedReason,
        },
        ip: params.ctx.ip,
        requestId: params.ctx.requestId,
      },
    });

    return {
      idempotent: false,
      submissionId: submission.id,
      status: PaymentSubmissionStatus.REJECTED,
      teamStatus: TeamStatus.INCOMPLETE,
    };
  });
}

export async function getPaymentScreenshot(params: {
  submissionId: string;
  session: AuthSession;
}) {
  const submission = await db.paymentSubmission.findUnique({
    where: { id: params.submissionId },
    include: {
      screenshot: true,
      team: {
        select: {
          leaderUserId: true,
          members: { select: { name: true, email: true, college: true, isLead: true } },
        },
      },
    },
  });

  if (!submission || !submission.screenshot) {
    throw new AppError(404, "SCREENSHOT_NOT_FOUND", "Payment screenshot not found.");
  }

  const email = normalizeEmail(params.session.email);
  const isMember = submission.team.members.some((m) => normalizeEmail(m.email) === email);
  if (
    params.session.role !== UserRole.SUPER_ADMIN &&
    submission.team.leaderUserId !== params.session.userId &&
    !isMember
  ) {
    throw new AppError(403, "FORBIDDEN", "You do not have permission to view this screenshot.");
  }

  return {
    data: Buffer.from(submission.screenshot.data),
    mimeType: submission.screenshot.mimeType,
    sizeBytes: submission.screenshot.sizeBytes,
  };
}

export async function getTeamReceipt(teamId: string, session: AuthSession) {
  const team = await db.team.findUnique({
    where: { id: teamId },
    include: {
      event: { select: { name: true, type: true, slug: true, currency: true } },
      members: { select: { name: true, email: true, college: true, isLead: true } },
      paymentSubmissions: {
        where: { status: PaymentSubmissionStatus.APPROVED },
        orderBy: { reviewedAt: "desc" },
        take: 1,
        include: {
          reviewedBy: { select: { email: true } },
        },
      },
    },
  });

  if (!team) {
    throw new AppError(404, "TEAM_NOT_FOUND", "Team not found.");
  }
  const email = normalizeEmail(session.email);
  const isMember = team.members.some((m) => normalizeEmail(m.email) === email);
  if (
    session.role !== UserRole.SUPER_ADMIN &&
    team.leaderUserId !== session.userId &&
    !isMember
  ) {
    throw new AppError(403, "FORBIDDEN", "You do not have permission to view this receipt.");
  }

  const submission = team.paymentSubmissions[0];
  if (!submission || team.status !== TeamStatus.PAID) {
    throw new AppError(404, "RECEIPT_UNAVAILABLE", "No verified payment receipt is available yet.");
  }

  const lead = team.members.find((m) => m.isLead);
  return {
    receiptNumber: `NS27-RCPT-${team.code}`,
    teamCode: team.code,
    teamName: team.name,
    eventName: team.event.name,
    leadName: lead?.name ?? "",
    leadCollege: lead?.college ?? "",
    utr: submission.utr,
    amountPaise: submission.amountPaise,
    currency: team.event.currency,
    method: "UPI QR",
    verifiedBy: submission.reviewedBy?.email ?? "SUPER_ADMIN",
    paidAt: (submission.reviewedAt ?? submission.createdAt).toISOString(),
  };
}
