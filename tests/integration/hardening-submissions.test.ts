import { afterAll, beforeAll, describe, expect, it } from "vitest";
import crypto from "node:crypto";
import { EventType, PrismaClient, SubmissionType, TeamStatus, UserRole } from "@prisma/client";
import { createSubmission } from "@/modules/events/submissions";
import type { AuthSession } from "@/modules/auth/session";

const dbUrl = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL;
const hasDb = Boolean(dbUrl);

describe.skipIf(!hasDb)("Hardening regressions: submissions status, deadline, concurrency & durable storage", () => {
  const prisma = new PrismaClient({
    datasources: dbUrl ? { db: { url: dbUrl } } : undefined,
  });
  const suffix = crypto.randomBytes(4).toString("hex");
  const ctx = { ip: "127.0.0.1", ipHash: `hard-ip-${suffix}` };
  const pdfBytes = Buffer.from("%PDF-1.4\n%hardening test\n");

  let eventId = "";
  let originalEndsAt = new Date();
  const createdTeamIds: string[] = [];
  const createdUserIds: string[] = [];

  function makeSession(userId: string, email: string): AuthSession {
    return {
      sessionId: crypto.randomUUID(),
      userId,
      email,
      role: UserRole.STUDENT,
      csrfSecret: "csrf",
      expiresAt: new Date(Date.now() + 3600_000),
    };
  }

  beforeAll(async () => {
    const ev = await prisma.event.findUniqueOrThrow({ where: { type: EventType.HACKATHON } });
    eventId = ev.id;
    originalEndsAt = ev.endsAt;
    await prisma.event.update({
      where: { id: eventId },
      data: { endsAt: new Date(Math.max(Date.now(), ev.startsAt.getTime()) + 7 * 86_400_000) },
    });
  });

  afterAll(async () => {
    await prisma.submission.deleteMany({ where: { teamId: { in: createdTeamIds } } });
    await prisma.team.deleteMany({ where: { id: { in: createdTeamIds } } });
    try {
      await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
    } catch {
      // Users referenced by append-only audit_logs cannot be deleted (ON DELETE SET NULL trigger).
    }
    await prisma.event.update({
      where: { id: eventId },
      data: { endsAt: originalEndsAt },
    });
    await prisma.$disconnect();
  });

  it("blocks unpaid teams from creating submissions", async () => {
    const user = await prisma.user.create({
      data: { email: `hard-unpaid-${suffix}@test.local`, role: UserRole.STUDENT },
    });
    createdUserIds.push(user.id);
    const team = await prisma.team.create({
      data: {
        eventId,
        leaderUserId: user.id,
        code: `NS27-HK-HU${suffix.slice(0, 3)}`.toUpperCase(),
        name: `HardUnpaid-${suffix}`,
        status: TeamStatus.INCOMPLETE,
      },
    });
    createdTeamIds.push(team.id);

    await expect(
      createSubmission({
        teamId: team.id,
        session: makeSession(user.id, user.email),
        type: SubmissionType.IDEA,
        title: "Unpaid Idea",
        description: "Should be blocked",
        ctx,
      }),
    ).rejects.toMatchObject({ code: "PAYMENT_REQUIRED" });
  });

  it("handles two concurrent submission uploads without version collision (FOR UPDATE)", async () => {
    const user = await prisma.user.create({
      data: { email: `hard-race-${suffix}@test.local`, role: UserRole.STUDENT },
    });
    createdUserIds.push(user.id);
    const team = await prisma.team.create({
      data: {
        eventId,
        leaderUserId: user.id,
        code: `NS27-HK-HR${suffix.slice(0, 3)}`.toUpperCase(),
        name: `HardRace-${suffix}`,
        status: TeamStatus.PAID,
      },
    });
    createdTeamIds.push(team.id);

    const session = makeSession(user.id, user.email);
    const [s1, s2] = await Promise.all([
      createSubmission({
        teamId: team.id,
        session,
        type: SubmissionType.PPT,
        title: "Deck A",
        file: { fileName: "deck-a.pdf", declaredMime: "application/pdf", bytes: pdfBytes },
        ctx,
      }),
      createSubmission({
        teamId: team.id,
        session,
        type: SubmissionType.PPT,
        title: "Deck B",
        file: { fileName: "deck-b.pdf", declaredMime: "application/pdf", bytes: pdfBytes },
        ctx,
      }),
    ]);

    expect([s1.version, s2.version].sort((a, b) => a - b)).toEqual([1, 2]);
  });
});
