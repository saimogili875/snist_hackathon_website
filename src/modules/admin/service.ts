import {
  PaymentSubmissionStatus,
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
import { ensureConfirmedTeamArtifacts, formatAmountInr } from "@/modules/payments/settlement";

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
    hackathonTotal,
    hackathonPaid,
    hackathonUnpaid,
    ideathonTotal,
    ideathonPaid,
    ideathonUnpaid,
  ] = await Promise.all([
    db.team.count(),
    db.team.count({ where: { status: TeamStatus.INCOMPLETE } }),
    db.team.count({ where: { status: TeamStatus.PAYMENT_PENDING } }),
    db.team.count({ where: { status: TeamStatus.PAID } }),
    db.team.count({ where: { status: TeamStatus.ON_HOLD } }),
    db.team.count({ where: { status: TeamStatus.REJECTED } }),
    db.paymentSubmission.count({ where: { status: PaymentSubmissionStatus.SUBMITTED } }),
    db.checkIn.count(),
    db.couponRedemption.count(),
    db.paymentSubmission.findMany({
      where: { status: PaymentSubmissionStatus.APPROVED },
      select: {
        amountPaise: true,
        reviewedAt: true,
        createdAt: true,
        team: { select: { event: { select: { slug: true } } } },
      },
    }),
    db.team.count({ where: { event: { slug: "hackathon" } } }),
    db.team.count({ where: { event: { slug: "hackathon" }, status: TeamStatus.PAID } }),
    db.team.count({
      where: {
        event: { slug: "hackathon" },
        status: { in: [TeamStatus.INCOMPLETE, TeamStatus.PAYMENT_PENDING] },
      },
    }),
    db.team.count({ where: { event: { slug: "ideathon" } } }),
    db.team.count({ where: { event: { slug: "ideathon" }, status: TeamStatus.PAID } }),
    db.team.count({
      where: {
        event: { slug: "ideathon" },
        status: { in: [TeamStatus.INCOMPLETE, TeamStatus.PAYMENT_PENDING] },
      },
    }),
  ]);

  let totalRevenuePaise = 0;
  let hackathonRevenuePaise = 0;
  let ideathonRevenuePaise = 0;
  const dateWiseMap = new Map<string, { dateIst: string; count: number; amountPaise: number }>();

  for (const p of capturedPayments) {
    totalRevenuePaise += p.amountPaise;
    const slug = p.team.event.slug;
    if (slug === "hackathon") hackathonRevenuePaise += p.amountPaise;
    if (slug === "ideathon") ideathonRevenuePaise += p.amountPaise;

    const dateKey = getIstParts(p.reviewedAt ?? p.createdAt).dateKey;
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
    byEvent: {
      hackathon: {
        totalTeams: hackathonTotal,
        paidTeams: hackathonPaid,
        unpaidTeams: hackathonUnpaid,
        revenuePaise: hackathonRevenuePaise,
      },
      ideathon: {
        totalTeams: ideathonTotal,
        paidTeams: ideathonPaid,
        unpaidTeams: ideathonUnpaid,
        revenuePaise: ideathonRevenuePaise,
      },
    },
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
  offset?: number;
}) {
  const offset = query.offset ?? 0;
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
      {
        members: {
          some: {
            isLead: true,
            OR: [
              { name: { contains: q, mode: "insensitive" } },
              { phoneE164: { contains: q, mode: "insensitive" } },
              { email: { contains: q, mode: "insensitive" } },
            ],
          },
        },
      },
      ...(isUuid ? [{ id: q }] : []),
    ];
  }

  const [total, teams] = await Promise.all([
    db.team.count({ where }),
    db.team.findMany({
      where,
      skip: offset,
      take: query.limit,
      orderBy: { [query.sortBy]: query.sortDir },
      include: {
        event: { select: { slug: true, name: true } },
        members: { where: { isLead: true }, select: { name: true, phoneE164: true, email: true, college: true } },
        problemStatement: { select: { code: true, track: true } },
        _count: { select: { members: true, submissions: true } },
      },
    }),
  ]);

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
    return { rows, total, limit: query.limit, offset, grouped: null };
  }

  const grouped: Record<string, typeof rows> = {};
  for (const r of rows) {
    const list = grouped[r.status] ?? [];
    list.push(r);
    grouped[r.status] = list;
  }
  return { rows, total, limit: query.limit, offset, grouped };
}

export async function getAdminTeamDetail(teamId: string) {
  const team = await db.team.findUnique({
    where: { id: teamId },
    include: {
      event: { select: { id: true, name: true, slug: true, feePaise: true, currency: true } },
      members: { orderBy: [{ isLead: "desc" }, { createdAt: "asc" }] },
      paymentSubmissions: {
        orderBy: { createdAt: "desc" },
        include: {
          reviewedBy: { select: { email: true } },
          screenshot: { select: { mimeType: true, sizeBytes: true } },
        },
      },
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
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`
      SELECT "id" FROM "teams" WHERE "id" = ${params.teamId}::uuid FOR UPDATE
    `;

    const existing = await tx.team.findUnique({
      where: { id: params.teamId },
      include: {
        event: {
          select: {
            id: true,
            name: true,
            feePaise: true,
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
    });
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

    const updated = await tx.team.update({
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

    if (nextStatus === TeamStatus.PAID && existing.status !== TeamStatus.PAID) {
      await ensureConfirmedTeamArtifacts(tx, {
        teamId: existing.id,
        eventId: existing.eventId,
        leaderUserId: existing.leaderUserId,
        teamName: updated.name,
        teamCode: existing.code,
        eventName: existing.event.name,
        whatsappCommunityUrl: existing.event.whatsappCommunityUrl,
        lead: existing.members[0],
        isFree: existing.event.feePaise <= 0,
        amountFormatted:
          existing.event.feePaise > 0
            ? formatAmountInr(existing.event.feePaise, existing.event.currency)
            : undefined,
      });
    }

    await tx.auditLog.create({
      data: {
        actorUserId: params.session.userId,
        actorRole: params.session.role,
        action: "ADMIN_TEAM_UPDATED",
        targetType: "Team",
        targetId: updated.id,
        beforeJson: { name: existing.name, status: existing.status, statusReason: existing.statusReason },
        afterJson: { name: updated.name, status: updated.status, statusReason: updated.statusReason },
        ip: params.ctx.ip,
        requestId: params.ctx.requestId,
      },
    });

    return updated;
  });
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

export async function listAdminPayments(query?: {
  q?: string;
  eventSlug?: "hackathon" | "ideathon" | "podcast";
  status?: PaymentSubmissionStatus;
  limit?: number;
  offset?: number;
}) {
  const limit = query?.limit ?? 50;
  const offset = query?.offset ?? 0;
  const where: Prisma.PaymentSubmissionWhereInput = {};

  if (query?.status) {
    where.status = query.status;
  }
  if (query?.eventSlug) {
    where.team = { event: { slug: query.eventSlug } };
  }
  if (query?.q && query.q.trim()) {
    const q = query.q.trim();
    where.OR = [
      { utr: { contains: q, mode: "insensitive" } },
      { team: { code: { contains: q, mode: "insensitive" } } },
      { team: { name: { contains: q, mode: "insensitive" } } },
    ];
  }

  const nowMs = Date.now();
  const [total, submissions] = await Promise.all([
    db.paymentSubmission.count({ where }),
    db.paymentSubmission.findMany({
      where,
      skip: offset,
      take: limit,
      orderBy: [{ status: "asc" }, { createdAt: "desc" }],
      include: {
        team: {
          select: {
            id: true,
            code: true,
            name: true,
            status: true,
            event: { select: { slug: true, name: true, currency: true } },
          },
        },
        reviewedBy: { select: { email: true } },
        screenshot: { select: { mimeType: true, sizeBytes: true } },
      },
    }),
  ]);

  return {
    payments: submissions.map((s) => ({
      id: s.id,
      teamId: s.team.id,
      teamCode: s.team.code,
      teamName: s.team.name,
      teamStatus: s.team.status,
      eventSlug: s.team.event.slug,
      eventName: s.team.event.name,
      utr: s.utr,
      amountPaise: s.amountPaise,
      currency: s.team.event.currency,
      status: s.status,
      rejectReason: s.rejectReason,
      screenshotUrl: `/api/payments/${s.id}/screenshot`,
      screenshotMimeType: s.screenshot?.mimeType ?? null,
      screenshotSizeBytes: s.screenshot?.sizeBytes ?? 0,
      reviewerName: s.reviewedBy?.email ?? null,
      ageMinutes: Math.max(0, Math.floor((nowMs - s.createdAt.getTime()) / 60_000)),
      dateIst: getIstParts(s.reviewedAt ?? s.createdAt).dateKey,
      createdAt: s.createdAt.toISOString(),
      reviewedAt: s.reviewedAt?.toISOString() ?? null,
    })),
    total,
    limit,
    offset,
  };
}

export async function listAdminLiveRecords(query: {
  resource: "submissions" | "checkins" | "coupons";
  eventSlug?: "hackathon" | "ideathon";
  q?: string;
  limit: number;
  offset: number;
}) {
  const q = query.q?.trim();
  const teamFilter: Prisma.TeamWhereInput = {
    ...(query.eventSlug ? { event: { slug: query.eventSlug } } : {}),
    ...(q
      ? {
          OR: [
            { code: { contains: q, mode: "insensitive" } },
            { name: { contains: q, mode: "insensitive" } },
          ],
        }
      : {}),
  };

  if (query.resource === "submissions") {
    const where: Prisma.SubmissionWhereInput = {
      ...(query.eventSlug ? { event: { slug: query.eventSlug } } : {}),
      ...(q
        ? {
            OR: [
              { title: { contains: q, mode: "insensitive" } },
              { team: { code: { contains: q, mode: "insensitive" } } },
              { team: { name: { contains: q, mode: "insensitive" } } },
            ],
          }
        : {}),
    };
    const [total, items] = await Promise.all([
      db.submission.count({ where }),
      db.submission.findMany({
        where,
        skip: query.offset,
        take: query.limit,
        orderBy: { createdAt: "desc" },
        include: {
          team: { select: { id: true, code: true, name: true } },
          event: { select: { slug: true, name: true } },
        },
      }),
    ]);
    return {
      resource: "submissions" as const,
      total,
      limit: query.limit,
      offset: query.offset,
      rows: items.map((s) => ({
        id: s.id,
        teamId: s.team.id,
        teamCode: s.team.code,
        teamName: s.team.name,
        eventSlug: s.event.slug,
        eventName: s.event.name,
        type: s.type,
        version: s.version,
        title: s.title,
        url: s.url,
        fileName: s.fileNameOriginal,
        reviewStatus: s.reviewStatus,
        createdAt: s.createdAt.toISOString(),
      })),
    };
  }

  if (query.resource === "checkins") {
    const where: Prisma.CheckInWhereInput = Object.keys(teamFilter).length > 0 ? { team: teamFilter } : {};
    const [total, items] = await Promise.all([
      db.checkIn.count({ where }),
      db.checkIn.findMany({
        where,
        skip: query.offset,
        take: query.limit,
        orderBy: { checkedInAt: "desc" },
        include: {
          team: { select: { id: true, code: true, name: true, event: { select: { slug: true, name: true } } } },
          member: { select: { name: true, email: true, isLead: true } },
        },
      }),
    ]);
    return {
      resource: "checkins" as const,
      total,
      limit: query.limit,
      offset: query.offset,
      rows: items.map((c) => ({
        id: c.id,
        teamId: c.team.id,
        teamCode: c.team.code,
        teamName: c.team.name,
        eventSlug: c.team.event.slug,
        eventName: c.team.event.name,
        memberName: c.member.name,
        memberEmail: c.member.email,
        isLead: c.member.isLead,
        checkedInAt: c.checkedInAt.toISOString(),
      })),
    };
  }

  const where: Prisma.CouponRedemptionWhereInput = Object.keys(teamFilter).length > 0 ? { team: teamFilter } : {};
  const [total, items] = await Promise.all([
    db.couponRedemption.count({ where }),
    db.couponRedemption.findMany({
      where,
      skip: query.offset,
      take: query.limit,
      orderBy: { redeemedAt: "desc" },
      include: {
        team: { select: { id: true, code: true, name: true, event: { select: { slug: true, name: true } } } },
        member: { select: { name: true, isLead: true } },
        meal: { select: { name: true } },
      },
    }),
  ]);
  return {
    resource: "coupons" as const,
    total,
    limit: query.limit,
    offset: query.offset,
    rows: items.map((r) => ({
      id: r.id,
      teamId: r.team.id,
      teamCode: r.team.code,
      teamName: r.team.name,
      eventSlug: r.team.event.slug,
      eventName: r.team.event.name,
      memberName: r.member.name,
      isLead: r.member.isLead,
      mealName: r.meal.name,
      redeemedAt: r.redeemedAt.toISOString(),
    })),
  };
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
