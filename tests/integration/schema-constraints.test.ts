import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { EventType, PrismaClient, QrPurpose, TeamStatus } from "@prisma/client";
import crypto from "node:crypto";

const dbUrl = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL;
const hasDb = Boolean(dbUrl);

describe.skipIf(!hasDb)("PostgreSQL schema constraints & append-only audit_logs", () => {
  const prisma = new PrismaClient({
    datasources: dbUrl ? { db: { url: dbUrl } } : undefined,
  });

  let hackathonId = "";
  let ideathonId = "";
  let leaderAId = "";
  let leaderBId = "";
  let hkTeamId = "";
  let idProblemId = "";
  const createdUserIds: string[] = [];
  const suffix = crypto.randomBytes(4).toString("hex");

  beforeAll(async () => {
    const hk = await prisma.event.findUniqueOrThrow({ where: { type: EventType.HACKATHON } });
    const id = await prisma.event.findUniqueOrThrow({ where: { type: EventType.IDEATHON } });
    hackathonId = hk.id;
    ideathonId = id.id;

    const idProblem = await prisma.problemStatement.findFirstOrThrow({
      where: { eventId: ideathonId },
    });
    idProblemId = idProblem.id;

    const uA = await prisma.user.create({ data: { email: `a-${suffix}@test.local` } });
    const uB = await prisma.user.create({ data: { email: `b-${suffix}@test.local` } });
    leaderAId = uA.id;
    leaderBId = uB.id;
    createdUserIds.push(uA.id, uB.id);

    const team = await prisma.team.create({
      data: {
        eventId: hackathonId,
        leaderUserId: leaderAId,
        code: `NS27-HK-T${suffix}`,
        name: `RootTeam-${suffix}`,
        status: TeamStatus.INCOMPLETE,
      },
    });
    hkTeamId = team.id;

    await prisma.teamMember.create({
      data: {
        teamId: hkTeamId,
        eventId: hackathonId,
        name: "Lead A",
        email: `lead-${suffix}@test.local`,
        phoneE164: "+919441714975",
        college: "SNIST",
        academicYear: "3",
        rollNumber: "24311A0501",
        isLead: true,
      },
    });
  });

  afterAll(async () => {
    await prisma.qrToken.deleteMany({ where: { teamId: hkTeamId } });
    await prisma.order.deleteMany({ where: { teamId: hkTeamId } });
    await prisma.team.deleteMany({ where: { leaderUserId: { in: createdUserIds } } });
    try {
      await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
    } catch {
      // Users referenced by append-only audit_logs cannot be deleted (ON DELETE SET NULL trigger).
    }
    await prisma.$disconnect();
  });

  it("rejects case-insensitive duplicate team name in the same event", async () => {
    await expect(
      prisma.team.create({
        data: {
          eventId: hackathonId,
          leaderUserId: leaderBId,
          code: `NS27-HK-D${suffix}`,
          name: `rootteam-${suffix}`.toUpperCase(),
          status: TeamStatus.INCOMPLETE,
        },
      }),
    ).rejects.toThrow();
  });

  it("rejects duplicate member email in the same event but allows it in Ideathon", async () => {
    const idTeam = await prisma.team.create({
      data: {
        eventId: ideathonId,
        leaderUserId: leaderAId,
        code: `NS27-ID-T${suffix}`,
        name: `IdeaTeam-${suffix}`,
        status: TeamStatus.INCOMPLETE,
      },
    });

    // Same email in Ideathon succeeds
    await expect(
      prisma.teamMember.create({
        data: {
          teamId: idTeam.id,
          eventId: ideathonId,
          name: "Lead A",
          email: `lead-${suffix}@test.local`,
          phoneE164: "+919441714975",
          college: "SNIST",
          academicYear: "3",
          rollNumber: "24311A0501",
          isLead: true,
        },
      }),
    ).resolves.toBeDefined();

    // Same email again in Hackathon fails
    await expect(
      prisma.teamMember.create({
        data: {
          teamId: hkTeamId,
          eventId: hackathonId,
          name: "Dup Lead",
          email: `lead-${suffix}@test.local`,
          phoneE164: "+919441714976",
          college: "SNIST",
          academicYear: "3",
          rollNumber: "24311A0502",
          isLead: false,
        },
      }),
    ).rejects.toThrow();
  });

  it("enforces single is_lead=true per team and valid E.164 phone", async () => {
    await expect(
      prisma.teamMember.create({
        data: {
          teamId: hkTeamId,
          eventId: hackathonId,
          name: "Second Lead",
          email: `secondlead-${suffix}@test.local`,
          phoneE164: "+919441714977",
          college: "SNIST",
          academicYear: "3",
          rollNumber: "24311A0503",
          isLead: true,
        },
      }),
    ).rejects.toThrow();

    await expect(
      prisma.teamMember.create({
        data: {
          teamId: hkTeamId,
          eventId: hackathonId,
          name: "Bad Phone",
          email: `badphone-${suffix}@test.local`,
          phoneE164: "9441714975",
          college: "SNIST",
          academicYear: "3",
          rollNumber: "24311A0504",
          isLead: false,
        },
      }),
    ).rejects.toThrow();
  });

  it("prevents cross-event problem statement FK on teams", async () => {
    await expect(
      prisma.team.update({
        where: { id: hkTeamId },
        data: { problemStatementId: idProblemId },
      }),
    ).rejects.toThrow();
  });

  it("prevents ON_HOLD / REJECTED without a statusReason", async () => {
    await expect(
      prisma.team.update({
        where: { id: hkTeamId },
        data: { status: TeamStatus.ON_HOLD, statusReason: null },
      }),
    ).rejects.toThrow();
  });

  it("allows only one active order and one active QR token per purpose", async () => {
    await prisma.order.create({
      data: {
        teamId: hkTeamId,
        eventId: hackathonId,
        razorpayOrderId: `order_1_${suffix}`,
        receipt: `rcpt_1_${suffix}`,
        amountPaise: 100000,
        status: "CREATED",
        createdByUserId: leaderAId,
      },
    });
    await expect(
      prisma.order.create({
        data: {
          teamId: hkTeamId,
          eventId: hackathonId,
          razorpayOrderId: `order_2_${suffix}`,
          receipt: `rcpt_2_${suffix}`,
          amountPaise: 100000,
          status: "ATTEMPTED",
          createdByUserId: leaderAId,
        },
      }),
    ).rejects.toThrow();

    await prisma.qrToken.create({
      data: {
        teamId: hkTeamId,
        eventId: hackathonId,
        purpose: QrPurpose.REGISTRATION,
        tokenHash: `hash1-${suffix}`,
      },
    });
    await expect(
      prisma.qrToken.create({
        data: {
          teamId: hkTeamId,
          eventId: hackathonId,
          purpose: QrPurpose.REGISTRATION,
          tokenHash: `hash2-${suffix}`,
        },
      }),
    ).rejects.toThrow();
  });

  it("enforces append-only audit_logs trigger", async () => {
    const log = await prisma.auditLog.create({
      data: { action: "TEST_CREATE", targetType: "Team", targetId: hkTeamId },
    });

    await expect(
      prisma.auditLog.update({ where: { id: log.id }, data: { action: "TAMPERED" } }),
    ).rejects.toThrow(/append-only/i);

    await expect(
      prisma.auditLog.delete({ where: { id: log.id } }),
    ).rejects.toThrow(/append-only/i);
  });
});
