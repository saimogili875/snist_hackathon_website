import { TeamStatus } from "@prisma/client";
import { db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { enforceRateLimit } from "@/lib/rate-limit";
import type { AuthSession } from "@/modules/auth/session";
import type { RequestContext } from "@/modules/auth/service";

/**
 * Selects and permanently locks a problem statement for a team in ONE transaction
 * using SELECT ... FOR UPDATE row locks so team_limit can never be exceeded.
 */
export async function lockProblemStatementForTeam(params: {
  teamId: string;
  problemStatementId: string;
  session: AuthSession;
  ctx: RequestContext;
}) {
  await enforceRateLimit({
    scope: "problem_lock_user",
    key: params.session.userId,
    maxRequests: 10,
    windowSeconds: 300,
  });

  return db.$transaction(async (tx) => {
    // 1. Lock team row first to avoid self-races on double-click.
    const teamRows = await tx.$queryRaw<
      Array<{
        id: string;
        event_id: string;
        leader_user_id: string;
        status: TeamStatus;
        locked_at: Date | null;
        problem_statement_id: string | null;
      }>
    >`
      SELECT "id", "event_id", "leader_user_id", "status", "locked_at", "problem_statement_id"
      FROM "teams"
      WHERE "id" = ${params.teamId}::uuid
      FOR UPDATE
    `;

    const team = teamRows[0];
    if (!team || team.leader_user_id !== params.session.userId) {
      throw new AppError(404, "TEAM_NOT_FOUND", "Team not found.");
    }
    if (team.status !== TeamStatus.PAID) {
      throw new AppError(
        409,
        "PAYMENT_REQUIRED",
        "Complete payment before locking a problem statement.",
      );
    }
    if (team.locked_at) {
      throw new AppError(
        409,
        "PROBLEM_ALREADY_LOCKED",
        "Your team has already locked a problem statement.",
      );
    }

    // 2. Lock problem_statements row to serialize capacity checks across competing teams.
    const problemRows = await tx.$queryRaw<
      Array<{
        id: string;
        event_id: string;
        code: string;
        title: string;
        team_limit: number | null;
        is_published: boolean;
      }>
    >`
      SELECT "id", "event_id", "code", "title", "team_limit", "is_published"
      FROM "problem_statements"
      WHERE "id" = ${params.problemStatementId}::uuid
        AND "event_id" = ${team.event_id}::uuid
      FOR UPDATE
    `;

    const problem = problemRows[0];
    if (!problem || !problem.is_published) {
      throw new AppError(
        404,
        "PROBLEM_NOT_FOUND",
        "Selected problem statement is not available for this event.",
      );
    }

    // 3. Enforce team limit strictly inside the lock.
    if (problem.team_limit !== null) {
      const activeCount = await tx.team.count({
        where: {
          problemStatementId: problem.id,
          status: { notIn: [TeamStatus.REJECTED, TeamStatus.REFUNDED] },
        },
      });
      if (activeCount >= problem.team_limit) {
        throw new AppError(
          409,
          "PROBLEM_LIMIT_REACHED",
          "This problem statement has reached its maximum team limit. Please choose another.",
        );
      }
    }

    const lockedAt = new Date();
    await tx.team.update({
      where: { id: team.id },
      data: {
        problemStatementId: problem.id,
        lockedAt,
      },
    });

    await tx.auditLog.create({
      data: {
        actorUserId: params.session.userId,
        actorRole: params.session.role,
        action: "TEAM_PROBLEM_LOCKED",
        targetType: "Team",
        targetId: team.id,
        afterJson: {
          problemStatementId: problem.id,
          problemCode: problem.code,
          lockedAt: lockedAt.toISOString(),
        },
        ip: params.ctx.ip,
        requestId: params.ctx.requestId,
      },
    });

    return {
      problemStatementId: problem.id,
      code: problem.code,
      title: problem.title,
      lockedAt: lockedAt.toISOString(),
    };
  });
}

export async function listProblemsForTeam(teamId: string, session: AuthSession) {
  const team = await db.team.findUnique({
    where: { id: teamId },
    select: {
      id: true,
      eventId: true,
      leaderUserId: true,
      problemStatementId: true,
      lockedAt: true,
    },
  });
  if (!team || team.leaderUserId !== session.userId) {
    throw new AppError(404, "TEAM_NOT_FOUND", "Team not found.");
  }

  const problems = await db.problemStatement.findMany({
    where: { eventId: team.eventId, isPublished: true },
    orderBy: { displayOrder: "asc" },
    select: {
      id: true,
      code: true,
      track: true,
      title: true,
      description: true,
      teamLimit: true,
      _count: {
        select: {
          teams: {
            where: { status: { notIn: [TeamStatus.REJECTED, TeamStatus.REFUNDED] } },
          },
        },
      },
    },
  });

  return {
    lockedProblemId: team.problemStatementId,
    lockedAt: team.lockedAt?.toISOString() ?? null,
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
  };
}
