import { EventType, SubmissionType, TeamStatus, UserRole } from "@prisma/client";
import { normalizeEmail } from "@/lib/crypto";
import { db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { enforceRateLimit } from "@/lib/rate-limit";
import { getStorageProvider } from "@/providers/storage";
import type { AuthSession } from "@/modules/auth/session";
import type { RequestContext } from "@/modules/auth/service";
import {
  HACKATHON_SUBMISSION_TYPES,
  IDEATHON_SUBMISSION_TYPES,
} from "@/modules/events/schemas";
import {
  signFileDownloadUrl,
  validateSubmissionUpload,
  verifyFileDownloadSignature,
} from "@/modules/events/upload-validation";

function allowedTypesForEvent(type: EventType): readonly SubmissionType[] {
  return type === EventType.IDEATHON ? IDEATHON_SUBMISSION_TYPES : HACKATHON_SUBMISSION_TYPES;
}

export async function createSubmission(params: {
  teamId: string;
  session: AuthSession;
  type: SubmissionType;
  title?: string;
  description?: string;
  url?: string;
  file?: { fileName: string; declaredMime: string; bytes: Buffer };
  ctx: RequestContext;
}) {
  await enforceRateLimit({
    scope: "submission_create_user",
    key: params.session.userId,
    maxRequests: 20,
    windowSeconds: 600,
  });

  const team = await db.team.findUnique({
    where: { id: params.teamId },
    include: { event: { select: { id: true, type: true, endsAt: true } } },
  });

  if (!team || team.leaderUserId !== params.session.userId) {
    throw new AppError(404, "TEAM_NOT_FOUND", "Team not found.");
  }

  if (team.status !== TeamStatus.PAID) {
    throw new AppError(
      403,
      "PAYMENT_REQUIRED",
      "Complete payment verification before submitting.",
    );
  }
  if (new Date() > team.event.endsAt) {
    throw new AppError(
      409,
      "SUBMISSION_DEADLINE_PASSED",
      "Submissions are closed for this event.",
    );
  }

  const allowedTypes = allowedTypesForEvent(team.event.type);
  if (!allowedTypes.includes(params.type)) {
    throw new AppError(400, "INVALID_SUBMISSION_TYPE", "Submission type is not valid for this event.");
  }

  let storedMeta: {
    fileKey: string;
    fileNameOriginal: string;
    fileMime: string;
    fileSizeBytes: number;
  } | null = null;

  if (params.file) {
    const validated = validateSubmissionUpload(params.file);
    await getStorageProvider().putPrivate({
      key: validated.storageKey,
      bytes: params.file.bytes,
      mimeType: validated.mimeType,
    });
    storedMeta = {
      fileKey: validated.storageKey,
      fileNameOriginal: validated.safeOriginalName,
      fileMime: validated.mimeType,
      fileSizeBytes: validated.sizeBytes,
    };
  }

  if (!params.url && !params.description && !storedMeta) {
    throw new AppError(400, "EMPTY_SUBMISSION", "Provide a description, an https:// link, or a file.");
  }

  const created = await db.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<Array<{ status: TeamStatus }>>`
      SELECT "status" FROM "teams" WHERE "id" = ${team.id}::uuid FOR UPDATE
    `;
    if (locked[0]?.status !== TeamStatus.PAID) {
      throw new AppError(
        403,
        "PAYMENT_REQUIRED",
        "Complete payment verification before submitting.",
      );
    }

    const latest = await tx.submission.findFirst({
      where: { teamId: team.id, type: params.type },
      orderBy: { version: "desc" },
      select: { version: true },
    });
    const nextVersion = (latest?.version ?? 0) + 1;

    return tx.submission.create({
      data: {
        teamId: team.id,
        eventId: team.event.id,
        type: params.type,
        version: nextVersion,
        title: params.title ?? null,
        description: params.description ?? null,
        url: params.url ?? null,
        fileKey: storedMeta?.fileKey ?? null,
        fileNameOriginal: storedMeta?.fileNameOriginal ?? null,
        fileMime: storedMeta?.fileMime ?? null,
        fileSizeBytes: storedMeta?.fileSizeBytes ?? null,
        submittedById: params.session.userId,
      },
    });
  });

  await db.auditLog.create({
    data: {
      actorUserId: params.session.userId,
      actorRole: params.session.role,
      action: "SUBMISSION_CREATED",
      targetType: "Submission",
      targetId: created.id,
      afterJson: {
        teamId: team.id,
        type: created.type,
        version: created.version,
        hasFile: Boolean(created.fileKey),
      },
      ip: params.ctx.ip,
      requestId: params.ctx.requestId,
    },
  });

  return {
    id: created.id,
    type: created.type,
    version: created.version,
    title: created.title,
    description: created.description,
    url: created.url,
    fileNameOriginal: created.fileNameOriginal,
    fileSizeBytes: created.fileSizeBytes,
    downloadUrl: created.fileKey ? signFileDownloadUrl(created.fileKey) : null,
    reviewStatus: created.reviewStatus,
    reviewerNotes: created.reviewerNotes,
    createdAt: created.createdAt.toISOString(),
  };
}

export async function listSubmissionsForTeam(teamId: string, session: AuthSession) {
  const team = await db.team.findUnique({
    where: { id: teamId },
    select: { id: true, leaderUserId: true },
  });
  if (!team || team.leaderUserId !== session.userId) {
    throw new AppError(404, "TEAM_NOT_FOUND", "Team not found.");
  }

  const rows = await db.submission.findMany({
    where: { teamId: team.id },
    orderBy: [{ type: "asc" }, { version: "desc" }],
  });

  return rows.map((row) => ({
    id: row.id,
    type: row.type,
    version: row.version,
    title: row.title,
    description: row.description,
    url: row.url,
    fileNameOriginal: row.fileNameOriginal,
    fileSizeBytes: row.fileSizeBytes,
    downloadUrl: row.fileKey ? signFileDownloadUrl(row.fileKey) : null,
    reviewStatus: row.reviewStatus,
    reviewerNotes: row.reviewerNotes,
    createdAt: row.createdAt.toISOString(),
  }));
}

export async function readAuthorizedSubmissionFile(params: {
  fileKey: string;
  exp: string | null;
  sig: string | null;
  session: AuthSession;
}): Promise<{ bytes: Buffer; mimeType: string; downloadName: string }> {
  if (!verifyFileDownloadSignature(params.fileKey, params.exp, params.sig)) {
    throw new AppError(403, "FILE_LINK_EXPIRED", "Download link is invalid or has expired.");
  }

  const email = normalizeEmail(params.session.email);
  const submission = await db.submission.findUnique({
    where: { fileKey: params.fileKey },
    include: {
      team: {
        select: {
          leaderUserId: true,
          members: { where: { email }, select: { id: true }, take: 1 },
        },
      },
    },
  });

  if (!submission) {
    throw new AppError(404, "FILE_NOT_FOUND", "File not found.");
  }

  const isOwner =
    submission.team.leaderUserId === params.session.userId ||
    submission.team.members.length > 0;
  const isSuperAdmin = params.session.role === UserRole.SUPER_ADMIN;
  if (!isOwner && !isSuperAdmin) {
    throw new AppError(403, "FORBIDDEN", "You do not have permission to download this file.");
  }

  const stored = await getStorageProvider().getPrivate(params.fileKey);
  return {
    bytes: stored.bytes,
    mimeType: stored.mimeType,
    downloadName: submission.fileNameOriginal ?? params.fileKey,
  };
}
