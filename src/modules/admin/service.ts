import {
  PaymentStatus,
  Prisma,
  QrPurpose,
  SubmissionReviewStatus,
  TeamStatus,
} from "@prisma/client";
import { db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { getIstParts } from "@/lib/time";
import type { AuthSession } from "@/modules/auth/session";
import type { RequestContext } from "@/modules/auth/service";
import { issueOpaqueQrToken } from "@/modules/checkin/qr-token";
import { writeAuditLog } from "@/modules/admin/audit";

export async function getAdminReportsSummary() {
  const [
    totalTeams,
    unpaidTeams,
    pendingPaymentTeams,
    paidTeams,
    onHoldTeams,
    rejectedTeams,
    mismatchPayments,
    totalCheckIns,
    totalCoupons,
    capturedPayments,
  ] = await Promise.all([
    db.team.count(),
    db.team.count({ where: { status: TeamStatus.INCOMPLETE } }),
    db.team.count({ where: { status: TeamStatus.PAYMENT_PENDING } }),
    db.team.count({ where: { status: TeamStatus.PAID } }),
    db.team.count({ where: { status: TeamStatus.ON_HOLD } }),
    db.team.count({ where: { status: TeamStatus.REJECTED } }),
    db.payment.count({ where: { status: PaymentStatus.MISMATCH } }),
    db.checkIn.count(),
    db.couponRedemption.count(),
    db.payment.findMany({
      where: { status: PaymentStatus.CAPTURED },
      select: { amountPaise: true, paidAt: true, createdAt: true },
    }),
  ]);

  let totalRevenuePaise = 0;
  const dateWiseMap = new Map<string, { dateIst: string; count: number; amountPaise: number }>();

  for (const p of capturedPayments) {
    totalRevenuePaise += p.amountPaise;
    const dateKey = getIstParts(p.paidAt ?? p.createdAt).dateKey;
    const entry = dateWiseMap.get(dateKey) ?? { dateIst: dateKey, count: 0, amountPaise: 0 };
    entry.count += 1;
    entry.amountPaise += p.amountPaise;
    dateWiseMap.set(dateKey, entry);
  }

  const dateWisePayments = [...dateWiseMap.values()].sort((a, b) =>
    b.dateIst.localeCompare(a.dateIst),
  );

  return {
    totalTeams,
    unpaidTeams,
    pendingPaymentTeams,
    savedButUnpaidTotal: unpaidTeams + pendingPaymentTeams,
    paidTeams,
    onHoldTeams,
    rejectedTeams,
    mismatchPayments,
    totalRevenuePaise,
    totalCheckIns,
    totalCoupons,
    dateWisePayments,
  };
}

export async function listAdminTeams(query: {
  q?: string;
  eventSlug?: "hackathon" | "ideathon";
  status?: TeamStatus;
  sortBy: "createdAt" | "code" | "name" | "status";
  sortDir: "asc" | "desc";
  groupByStatus: boolean;
  limit: number;
}) {
  const where: Prisma.TeamWhereInput = {};
  if (query.eventSlug) {
    where.event = { slug: query.eventSlug };
  }
  if (query.status) {
    where.status = query.status;
  }
  if (query.q && query.q.trim()) {
    const q = query.q.trim();
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(q);
    where.OR = [
      { name: { contains: q, mode: "insensitive" } },
      { code: { contains: q, mode: "insensitive" } },
      ...(isUuid ? [{ id: q }] : []),
    ];
  }

  const teams = await db.team.findMany({
    where,
    take: query.limit,
    orderBy: { [query.sortBy]: query.sortDir },
    include: {
      event: { select: { slug: true, name: true } },
      members: { where: { isLead: true }, select: { name: true, phoneE164: true, email: true, college: true } },
      problemStatement: { select: { code: true, track: true } },
      _count: { select: { members: true, submissions: true } },
    },
  });

  const rows = teams.map((t) => {
    const lead = t.members[0];
    return {
      id: t.id,
      code: t.code,
      name: t.name,
      eventSlug: t.event.slug,
      eventName: t.event.name,
      status: t.status,
      statusReason: t.statusReason,
      leadName: lead?.name ?? "",
      leadMobile: lead?.phoneE164 ?? "",
      leadEmail: lead?.email ?? "",
      college: lead?.college ?? "",
      memberCount: t._count.members,
      submissionCount: t._count.submissions,
      problemTrack: t.problemStatement ? `${t.problemStatement.code} ${t.problemStatement.track}` : null,
      createdAt: t.createdAt.toISOString(),
    };
  });

  if (!query.groupByStatus) {
    return { rows, grouped: null };
  }

  const grouped: Record<string, typeof rows> = {};
  for (const r of rows) {
    const list = grouped[r.status] ?? [];
    list.push(r);
    grouped[r.status] = list;
  }
  return { rows, grouped };
}

export async function getAdminTeamDetail(teamId: string) {
  const team = await db.team.findUnique({
    where: { id: teamId },
    include: {
      event: { select: { id: true, name: true, slug: true, feePaise: true, currency: true } },
      members: { orderBy: [{ isLead: "desc" }, { createdAt: "asc" }] },
      orders: { orderBy: { createdAt: "desc" } },
      payments: { orderBy: { createdAt: "desc" } },
      problemStatement: true,
      submissions: { orderBy: [{ type: "asc" }, { version: "desc" }] },
      mentorAssignments: { include: { mentor: true } },
      venueAllotment: { include: { venue: true } },
      qrTokens: { orderBy: { createdAt: "desc" } },
      checkIns: true,
      couponRedemptions: { include: { meal: true } },
    },
  });

  if (!team) throw new AppError(404, "TEAM_NOT_FOUND", "Team not found.");
  return team;
}

export async function updateAdminTeam(params: {
  teamId: string;
  name?: string;
  status?: TeamStatus;
  statusReason?: string | null;
  session: AuthSession;
  ctx: RequestContext;
}) {
  const existing = await db.team.findUnique({ where: { id: params.teamId } });
  if (!existing) throw new AppError(404, "TEAM_NOT_FOUND", "Team not found.");

  const nextStatus = params.status ?? existing.status;
  const nextReason =
    nextStatus === TeamStatus.ON_HOLD || nextStatus === TeamStatus.REJECTED
      ? (params.statusReason ?? existing.statusReason ?? "").trim()
      : params.statusReason === undefined
        ? existing.statusReason
        : params.statusReason;

  if (
    (nextStatus === TeamStatus.ON_HOLD || nextStatus === TeamStatus.REJECTED) &&
    !nextReason
  ) {
    throw new AppError(400, "REASON_REQUIRED", "A reason is required for ON_HOLD or REJECTED status.");
  }

  const updated = await db.team.update({
    where: { id: params.teamId },
    data: {
      ...(params.name ? { name: params.name.trim() } : {}),
      ...(params.status
        ? {
            previousStatus: existing.status,
            status: nextStatus,
            statusReason: nextReason,
          }
        : {}),
    },
  });

  await writeAuditLog({
    session: params.session,
    action: "ADMIN_TEAM_UPDATED",
    targetType: "Team",
    targetId: updated.id,
    before: { name: existing.name, status: existing.status, statusReason: existing.statusReason },
    after: { name: updated.name, status: updated.status, statusReason: updated.statusReason },
    ctx: params.ctx,
  });

  return updated;
}

export async function reissueTeamQr(params: {
  teamId: string;
  purpose: QrPurpose;
  reason: string;
  session: AuthSession;
  ctx: RequestContext;
}) {
  const team = await db.team.findUnique({
    where: { id: params.teamId },
    select: { id: true, eventId: true },
  });
  if (!team) throw new AppError(404, "TEAM_NOT_FOUND", "Team not found.");

  const { qrTokenId, tokenHash } = issueOpaqueQrToken();
  const now = new Date();

  await db.$transaction(async (tx) => {
    await tx.qrToken.updateMany({
      where: { teamId: team.id, purpose: params.purpose, revokedAt: null },
      data: {
        revokedAt: now,
        revokedById: params.session.userId,
        revokeReason: params.reason,
      },
    });
    await tx.qrToken.create({
      data: {
        id: qrTokenId,
        teamId: team.id,
        eventId: team.eventId,
        purpose: params.purpose,
        tokenHash,
        issuedById: params.session.userId,
      },
    });
  });

  await writeAuditLog({
    session: params.session,
    action: "ADMIN_QR_REISSUED",
    targetType: "Team",
    targetId: team.id,
    after: { purpose: params.purpose, newQrTokenId: qrTokenId, reason: params.reason },
    ctx: params.ctx,
  });

  return { qrTokenId, purpose: params.purpose };
}

export async function updateAdminEventConfig(params: {
  eventId: string;
  feePaise?: number;
  whatsappCommunityUrl?: string | null;
  session: AuthSession;
  ctx: RequestContext;
}) {
  const existing = await db.event.findUnique({
    where: { id: params.eventId },
    select: {
      id: true,
      slug: true,
      name: true,
      feePaise: true,
      currency: true,
      whatsappCommunityUrl: true,
    },
  });
  if (!existing) throw new AppError(404, "EVENT_NOT_FOUND", "Event not found.");

  const nextUrl =
    params.whatsappCommunityUrl === undefined
      ? existing.whatsappCommunityUrl
      : params.whatsappCommunityUrl === null || params.whatsappCommunityUrl === ""
        ? null
        : params.whatsappCommunityUrl.trim();

  const nextFee = params.feePaise === undefined ? existing.feePaise : params.feePaise;

  const updated = await db.$transaction(async (tx) => {
    const row = await tx.event.update({
      where: { id: existing.id },
      data: {
        feePaise: nextFee,
        whatsappCommunityUrl: nextUrl,
      },
      select: {
        id: true,
        slug: true,
        name: true,
        feePaise: true,
        currency: true,
        whatsappCommunityUrl: true,
      },
    });

    await tx.auditLog.create({
      data: {
        actorUserId: params.session.userId,
        actorRole: params.session.role,
        action: "ADMIN_EVENT_UPDATED",
        targetType: "Event",
        targetId: row.id,
        beforeJson: {
          slug: existing.slug,
          feePaise: existing.feePaise,
          whatsappCommunityUrl: existing.whatsappCommunityUrl,
        },
        afterJson: {
          slug: row.slug,
          feePaise: row.feePaise,
          whatsappCommunityUrl: row.whatsappCommunityUrl,
        },
        ip: params.ctx.ip,
        userAgent: params.ctx.userAgent?.slice(0, 512),
        requestId: params.ctx.requestId,
      },
    });

    return row;
  });

  return updated;
}

export async function listAdminPayments() {
  const payments = await db.payment.findMany({
    take: 200,
    orderBy: { createdAt: "desc" },
    include: {
      team: { select: { id: true, code: true, name: true, status: true, event: { select: { name: true } } } },
    },
  });

  return payments.map((p) => ({
    id: p.id,
    orderId: p.orderId,
    teamId: p.team.id,
    teamCode: p.team.code,
    teamName: p.team.name,
    teamStatus: p.team.status,
    eventName: p.team.event.name,
    razorpayOrderId: p.razorpayOrderId,
    razorpayPaymentId: p.razorpayPaymentId,
    amountPaise: p.amountPaise,
    currency: p.currency,
    status: p.status,
    verifiedVia: p.verifiedVia,
    mismatchReason: p.mismatchReason,
    dateIst: getIstParts(p.paidAt ?? p.createdAt).dateKey,
    paidAt: (p.paidAt ?? p.createdAt).toISOString(),
  }));
}

export async function getAdminContentBundle() {
  const [events, problems, schedule, countdowns, announcements, mentors, venues, flags, settings, rules, submissions, teamsBrief] =
    await Promise.all([
      db.event.findMany({ orderBy: { displayOrder: "asc" } }),
      db.problemStatement.findMany({
        orderBy: [{ eventId: "asc" }, { displayOrder: "asc" }],
        include: { event: { select: { slug: true, name: true } }, _count: { select: { teams: true } } },
      }),
      db.scheduleItem.findMany({
        orderBy: [{ eventId: "asc" }, { startsAt: "asc" }],
        include: { event: { select: { slug: true, name: true } } },
      }),
      db.countdownCheckpoint.findMany({
        orderBy: [{ eventId: "asc" }, { targetAt: "asc" }],
        include: { event: { select: { slug: true, name: true } } },
      }),
      db.announcement.findMany({
        orderBy: { createdAt: "desc" },
        include: { event: { select: { slug: true, name: true } } },
      }),
      db.mentor.findMany({
        orderBy: { name: "asc" },
        include: { _count: { select: { assignments: true } } },
      }),
      db.venue.findMany({
        orderBy: { name: "asc" },
        include: { _count: { select: { allotments: true } } },
      }),
      db.featureFlag.findMany({ orderBy: { key: "asc" } }),
      db.setting.findMany({ orderBy: { key: "asc" } }),
      db.rule.findMany({ orderBy: { displayOrder: "asc" } }),
      db.submission.findMany({
        take: 100,
        orderBy: { createdAt: "desc" },
        include: { team: { select: { code: true, name: true } }, event: { select: { name: true } } },
      }),
      db.team.findMany({
        select: { id: true, code: true, name: true, status: true },
        orderBy: { code: "asc" },
      }),
    ]);

  return {
    events,
    problems,
    schedule,
    countdowns,
    announcements,
    mentors,
    venues,
    flags,
    settings,
    rules,
    submissions,
    teamsBrief,
  };
}

export async function reviewSubmission(params: {
  submissionId: string;
  reviewStatus: SubmissionReviewStatus;
  reviewerNotes?: string | null;
  session: AuthSession;
  ctx: RequestContext;
}) {
  const existing = await db.submission.findUnique({ where: { id: params.submissionId } });
  if (!existing) throw new AppError(404, "SUBMISSION_NOT_FOUND", "Submission not found.");

  const updated = await db.submission.update({
    where: { id: params.submissionId },
    data: {
      reviewStatus: params.reviewStatus,
      reviewerNotes: params.reviewerNotes ?? null,
      reviewedById: params.session.userId,
      reviewedAt: new Date(),
    },
  });

  await writeAuditLog({
    session: params.session,
    action: "ADMIN_SUBMISSION_REVIEWED",
    targetType: "Submission",
    targetId: updated.id,
    before: { reviewStatus: existing.reviewStatus },
    after: { reviewStatus: updated.reviewStatus },
    ctx: params.ctx,
  });

  return updated;
}

export async function listAuditLogs(limit = 100) {
  return db.auditLog.findMany({
    take: Math.min(200, Math.max(1, limit)),
    orderBy: { createdAt: "desc" },
    include: { actor: { select: { email: true, role: true } } },
  });
}
