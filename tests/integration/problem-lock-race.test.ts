import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { EventType, PrismaClient, TeamStatus, UserRole } from "@prisma/client";
import crypto from "node:crypto";
import { lockProblemStatementForTeam } from "@/modules/events/problem-lock";
import type { AuthSession } from "@/modules/auth/session";

const dbUrl = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL;
const hasDb = Boolean(dbUrl);

describe.skipIf(!hasDb)("Problem statement row-lock concurrency (PostgreSQL)", () => {
  const prisma = new PrismaClient({
    datasources: dbUrl ? { db: { url: dbUrl } } : undefined,
  });
  const suffix = crypto.randomBytes(4).toString("hex");
  let problemId = "";
  let hackathonId = "";
  const userIds: string[] = [];
  const teamIds: string[] = [];
  const sessions: AuthSession[] = [];

  beforeAll(async () => {
    const hk = await prisma.event.findUniqueOrThrow({ where: { type: EventType.HACKATHON } });
    hackathonId = hk.id;

    const ps = await prisma.problemStatement.create({
      data: {
        eventId: hackathonId,
        code: `RACE-${suffix}`,
        track: "Open Innovation",
        title: `Race Track ${suffix}`,
        description: "Test capacity limit = 2",
        teamLimit: 2,
        isPublished: true,
      },
    });
    problemId = ps.id;

    for (let i = 0; i < 6; i++) {
      const u = await prisma.user.create({
        data: { email: `race-${i}-${suffix}@test.local`, role: UserRole.STUDENT },
      });
      userIds.push(u.id);
      const t = await prisma.team.create({
        data: {
          eventId: hackathonId,
          leaderUserId: u.id,
          code: `NS27-HK-R${i}-${suffix}`,
          name: `RaceTeam-${i}-${suffix}`,
          status: TeamStatus.PAID,
        },
      });
      teamIds.push(t.id);
      sessions.push({
        sessionId: crypto.randomUUID(),
        userId: u.id,
        email: u.email,
        role: UserRole.STUDENT,
        csrfSecret: "csrf",
        expiresAt: new Date(Date.now() + 3600_000),
      });
    }
  });

  afterAll(async () => {
    await prisma.team.deleteMany({ where: { id: { in: teamIds } } });
    await prisma.problemStatement.deleteMany({ where: { id: problemId } });
    try {
      await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    } catch {
      // Users referenced by append-only audit_logs cannot be deleted (ON DELETE SET NULL trigger).
    }
    await prisma.$disconnect();
  });

  it("allows exactly team_limit=2 teams under 6 concurrent lock requests", async () => {
    const results = await Promise.allSettled(
      teamIds.map((teamId, idx) =>
        lockProblemStatementForTeam({
          teamId,
          problemStatementId: problemId,
          session: sessions[idx]!,
          ctx: { ip: "127.0.0.1", ipHash: `ip-${suffix}-${idx}` },
        }),
      ),
    );

    const fulfilled = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r) => r.status === "rejected");
    expect(fulfilled).toHaveLength(2);
    expect(rejected).toHaveLength(4);

    const countInDb = await prisma.team.count({ where: { problemStatementId: problemId } });
    expect(countInDb).toBe(2);
  });
});
