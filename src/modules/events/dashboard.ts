import { EventType, QrPurpose, TeamStatus } from "@prisma/client";
import { normalizeEmail } from "@/lib/crypto";
import { db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { deriveQrTokenFromId } from "@/modules/checkin/qr-token";
import { signFileDownloadUrl } from "@/modules/events/upload-validation";
import { sanitizeCommunityUrl } from "@/modules/payments/settlement";
import type { AuthSession } from "@/modules/auth/session";

export interface TeamDashboardPayload {
  team: {
    id: string;
    code: string;
    name: string;
    status: TeamStatus;
    statusReason: string | null;
    problemStatementId: string | null;
    lockedAt: string | null;
    createdAt: string;
  };
  event: {
    id: string;
    type: EventType;
    slug: string;
    name: string;
    feePaise: number;
    currency: string;
    registrationDeadline: string;
    startsAt: string;
    endsAt: string;
    whatsappCommunityUrl: string | null; // Null until PAYMENT_PENDING or PAID
  };
  members: Array<{
    id: string;
    name: string;
    email: string;
    phoneE164: string;
    college: string;
    academicYear: string;
    rollNumber: string;
    isLead: boolean;
  }>;
  payments: Array<{
    id: string;
    utr: string | null;
    amountPaise: number;
    currency: string;
    status: string;
    rejectReason: string | null;
    createdAt: string;
    reviewedAt: string | null;
    screenshotUrl: string;
  }>;
  qrs: {
    registrationToken: string | null;
    foodCouponToken: string | null;
  };
  problems: Array<{
    id: string;
    code: string;
    track: string;
    title: string;
    description: string;
    teamLimit: number | null;
    usedSlots: number;
    remainingSlots: number | null;
    isFull: boolean;
  }>;
  schedule: Array<{
    id: string;
    title: string;
    description: string | null;
    startsAt: string;
    endsAt: string;
    location: string | null;
    category: string | null;
  }>;
  countdowns: Array<{
    id: string;
    title: string;
    description: string | null;
    targetAt: string;
  }>;
  submissions: Array<{
    id: string;
    type: string;
    version: number;
    title: string | null;
    description: string | null;
    url: string | null;
    fileNameOriginal: string | null;
    downloadUrl: string | null;
    reviewStatus: string;
    reviewerNotes: string | null;
    createdAt: string;
  }>;
  mentors: Array<{
    id: string;
    name: string;
    organization: string | null;
    expertise: string;
    bio: string | null;
    notes: string | null;
  }>;
  venue: {
    name: string;
    building: string;
    floor: string | null;
    hall: string;
    seatLabel: string | null;
    notes: string | null;
  } | null;
  announcements: Array<{
    id: string;
    title: string;
    body: string;
    severity: string;
    isPinned: boolean;
    publishedAt: string | null;
  }>;
  rules: Array<{
    id: string;
    title: string;
    bodyMarkdown: string;
  }>;
  flags: Record<string, { isEnabled: boolean; comingSoonMessage: string | null }>;
  help: { phone: string; email: string; chatbotEnabled: boolean; askDoubtIntro: string };
}

/**
 * Loads the complete student dashboard strictly scoped to the signed-in team lead.
 * Never returns FOOD_COUPON QR unless status === PAID.
 * Returns whatsappCommunityUrl when status === PAYMENT_PENDING or PAID.
 */
export async function getStudentDashboardBySlug(
  eventSlug: "podcast" | "hackathon" | "ideathon",
  session: AuthSession,
): Promise<TeamDashboardPayload | null> {
  const event = await db.event.findUnique({ where: { slug: eventSlug } });
  if (!event) return null;

  const email = normalizeEmail(session.email);
  const team = await db.team.findFirst({
    where: {
      eventId: event.id,
      OR: [{ leaderUserId: session.userId }, { members: { some: { email } } }],
    },
    include: {
      members: { orderBy: [{ isLead: "desc" }, { createdAt: "asc" }] },
      paymentSubmissions: { orderBy: { createdAt: "desc" }, take: 10 },
      qrTokens: { where: { revokedAt: null } },
      submissions: { orderBy: [{ type: "asc" }, { version: "desc" }] },
      mentorAssignments: { include: { mentor: true } },
      venueAllotment: { include: { venue: true } },
    },
  });

  if (!team) return null;

  const [problems, schedule, countdowns, announcements, rules, flagRows, settingsRows] =
    await Promise.all([
      db.problemStatement.findMany({
        where: { eventId: event.id, isPublished: true },
        orderBy: { displayOrder: "asc" },
        include: {
          _count: {
            select: {
              teams: { where: { status: { notIn: [TeamStatus.REJECTED, TeamStatus.REFUNDED] } } },
            },
          },
        },
      }),
      db.scheduleItem.findMany({
        where: { eventId: event.id, isPublished: true },
        orderBy: [{ displayOrder: "asc" }, { startsAt: "asc" }],
      }),
      db.countdownCheckpoint.findMany({
        where: { eventId: event.id, isPublished: true },
        orderBy: [{ displayOrder: "asc" }, { targetAt: "asc" }],
      }),
      db.announcement.findMany({
        where: {
          isPublished: true,
          OR: [{ eventId: event.id }, { eventId: null }],
        },
        orderBy: [{ isPinned: "desc" }, { publishedAt: "desc" }],
        take: 25,
      }),
      db.rule.findMany({
        where: { isPublished: true, OR: [{ eventId: event.id }, { eventId: null }] },
        orderBy: { displayOrder: "asc" },
      }),
      db.featureFlag.findMany({
        where: { OR: [{ eventId: event.id }, { eventId: null }] },
      }),
      db.setting.findMany({
        where: {
          key: { in: ["help.phone", "help.email", "chatbot.enabled", "ask_doubt.intro"] },
        },
      }),
    ]);

  const isPaid = team.status === TeamStatus.PAID;
  const canSeeWhatsapp = isPaid || team.status === TeamStatus.PAYMENT_PENDING;
  const regQr = team.qrTokens.find((q) => q.purpose === QrPurpose.REGISTRATION);
  const foodQr = team.qrTokens.find((q) => q.purpose === QrPurpose.FOOD_COUPON);

  const flags: Record<string, { isEnabled: boolean; comingSoonMessage: string | null }> = {};
  for (const f of flagRows) {
    flags[f.key] = { isEnabled: f.isEnabled, comingSoonMessage: f.comingSoonMessage };
  }

  const settingMap = new Map(settingsRows.map((s) => [s.key, s.valueJson]));

  return {
    team: {
      id: team.id,
      code: team.code,
      name: team.name,
      status: team.status,
      statusReason: team.statusReason,
      problemStatementId: team.problemStatementId,
      lockedAt: team.lockedAt?.toISOString() ?? null,
      createdAt: team.createdAt.toISOString(),
    },
    event: {
      id: event.id,
      type: event.type,
      slug: event.slug,
      name: event.name,
      feePaise: event.feePaise,
      currency: event.currency,
      registrationDeadline: event.registrationDeadline.toISOString(),
      startsAt: event.startsAt.toISOString(),
      endsAt: event.endsAt.toISOString(),
      whatsappCommunityUrl: canSeeWhatsapp
        ? sanitizeCommunityUrl(event.whatsappCommunityUrl)
        : null,
    },
    members: team.members.map((m) => ({
      id: m.id,
      name: m.name,
      email: m.email,
      phoneE164: m.phoneE164,
      college: m.college,
      academicYear: m.academicYear,
      rollNumber: m.rollNumber,
      isLead: m.isLead,
    })),
    payments: team.paymentSubmissions.map((p) => ({
      id: p.id,
      utr: p.utr,
      amountPaise: p.amountPaise,
      currency: event.currency,
      status: p.status,
      rejectReason: p.rejectReason,
      createdAt: p.createdAt.toISOString(),
      reviewedAt: p.reviewedAt?.toISOString() ?? null,
      screenshotUrl: `/api/payments/${p.id}/screenshot`,
    })),
    qrs: {
      registrationToken: regQr ? deriveQrTokenFromId(regQr.id).rawToken : null,
      foodCouponToken: isPaid && foodQr ? deriveQrTokenFromId(foodQr.id).rawToken : null,
    },
    problems: problems.map((p) => ({
      id: p.id,
      code: p.code,
      track: p.track,
      title: p.title,
      description: p.description,
      teamLimit: p.teamLimit,
      usedSlots: p._count.teams,
      remainingSlots: p.teamLimit === null ? null : Math.max(0, p.teamLimit - p._count.teams),
      isFull: p.teamLimit !== null && p._count.teams >= p.teamLimit,
    })),
    schedule: schedule.map((s) => ({
      id: s.id,
      title: s.title,
      description: s.description,
      startsAt: s.startsAt.toISOString(),
      endsAt: s.endsAt.toISOString(),
      location: s.location,
      category: s.category,
    })),
    countdowns: countdowns.map((c) => ({
      id: c.id,
      title: c.title,
      description: c.description,
      targetAt: c.targetAt.toISOString(),
    })),
    submissions: team.submissions.map((sub) => ({
      id: sub.id,
      type: sub.type,
      version: sub.version,
      title: sub.title,
      description: sub.description,
      url: sub.url,
      fileNameOriginal: sub.fileNameOriginal,
      downloadUrl: sub.fileKey ? signFileDownloadUrl(sub.fileKey) : null,
      reviewStatus: sub.reviewStatus,
      reviewerNotes: sub.reviewerNotes,
      createdAt: sub.createdAt.toISOString(),
    })),
    mentors: team.mentorAssignments.map((ma) => ({
      id: ma.mentor.id,
      name: ma.mentor.name,
      organization: ma.mentor.organization,
      expertise: ma.mentor.expertise,
      bio: ma.mentor.bio,
      notes: ma.notes,
    })),
    venue: team.venueAllotment
      ? {
          name: team.venueAllotment.venue.name,
          building: team.venueAllotment.venue.building,
          floor: team.venueAllotment.venue.floor,
          hall: team.venueAllotment.venue.hall,
          seatLabel: team.venueAllotment.seatLabel,
          notes: team.venueAllotment.venue.notes,
        }
      : null,
    announcements: announcements.map((a) => ({
      id: a.id,
      title: a.title,
      body: a.body,
      severity: a.severity,
      isPinned: a.isPinned,
      publishedAt: a.publishedAt?.toISOString() ?? null,
    })),
    rules: rules.map((r) => ({ id: r.id, title: r.title, bodyMarkdown: r.bodyMarkdown })),
    flags,
    help: {
      phone: typeof settingMap.get("help.phone") === "string" ? (settingMap.get("help.phone") as string) : "9441714975",
      email: typeof settingMap.get("help.email") === "string" ? (settingMap.get("help.email") as string) : "navasrushti@sreenidhi.edu.in",
      chatbotEnabled: settingMap.get("chatbot.enabled") !== false,
      askDoubtIntro:
        typeof settingMap.get("ask_doubt.intro") === "string"
          ? (settingMap.get("ask_doubt.intro") as string)
          : "Ask about schedules, rules, or tracks. Unsure? Call 9441714975 or email navasrushti@sreenidhi.edu.in.",
    },
  };
}

export async function getTeamQrSvgData(
  teamId: string,
  purpose: QrPurpose,
  session: AuthSession,
) {
  const email = normalizeEmail(session.email);
  const team = await db.team.findFirst({
    where: {
      id: teamId,
      OR: [{ leaderUserId: session.userId }, { members: { some: { email } } }],
    },
    select: { id: true, status: true },
  });
  if (!team) {
    throw new AppError(404, "TEAM_NOT_FOUND", "Team not found.");
  }
  if (purpose === QrPurpose.FOOD_COUPON && team.status !== TeamStatus.PAID) {
    throw new AppError(403, "PAYMENT_REQUIRED", "Food coupon QR unlocks after payment verification.");
  }

  const qrRow = await db.qrToken.findFirst({
    where: { teamId: team.id, purpose, revokedAt: null },
    select: { id: true },
  });
  if (!qrRow) {
    throw new AppError(404, "QR_NOT_FOUND", "No active QR token found.");
  }
  return deriveQrTokenFromId(qrRow.id).rawToken;
}
