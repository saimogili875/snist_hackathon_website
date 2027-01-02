import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { EventType, PrismaClient, QrPurpose, TeamStatus, UserRole } from "@prisma/client";
import crypto from "node:crypto";
import { issueOpaqueQrToken } from "@/modules/checkin/qr-token";
import { redeemFoodCoupon } from "@/modules/checkin/service";
import type { AuthSession } from "@/modules/auth/session";

const dbUrl = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL;
const hasDb = Boolean(dbUrl);

describe.skipIf(!hasDb)("Two scanners redeeming the same food coupon concurrently (PostgreSQL)", () => {
  const prisma = new PrismaClient({
    datasources: dbUrl ? { db: { url: dbUrl } } : undefined,
  });
  const suffix = crypto.randomBytes(4).toString("hex");
  let volunteer1: AuthSession;
  let volunteer2: AuthSession;
  let userIds: string[] = [];
  let teamId = "";
  let memberId = "";
  let mealId = "";
  let rawFoodToken = "";

  beforeAll(async () => {
    const hk = await prisma.event.findUniqueOrThrow({ where: { type: EventType.HACKATHON } });
    const meal = await prisma.meal.findFirstOrThrow({ where: { eventId: hk.id, isActive: true } });
    mealId = meal.id;

    const lead = await prisma.user.create({ data: { email: `cpn-lead-${suffix}@test.local` } });
    const v1 = await prisma.user.create({ data: { email: `cpn-v1-${suffix}@test.local`, role: UserRole.VOLUNTEER } });
    const v2 = await prisma.user.create({ data: { email: `cpn-v2-${suffix}@test.local`, role: UserRole.VOLUNTEER } });
    userIds = [lead.id, v1.id, v2.id];

    volunteer1 = { sessionId: crypto.randomUUID(), userId: v1.id, email: v1.email, role: UserRole.VOLUNTEER, csrfSecret: "c", expiresAt: new Date(Date.now() + 3600_000) };
    volunteer2 = { sessionId: crypto.randomUUID(), userId: v2.id, email: v2.email, role: UserRole.VOLUNTEER, csrfSecret: "c", expiresAt: new Date(Date.now() + 3600_000) };

    const team = await prisma.team.create({
      data: {
        eventId: hk.id,
        leaderUserId: lead.id,
        code: `NS27-HK-C${suffix}`,
        name: `CouponTeam-${suffix}`,
        status: TeamStatus.PAID,
      },
    });
    teamId = team.id;

    const member = await prisma.teamMember.create({
      data: {
        teamId,
        eventId: hk.id,
        name: "Hungry Builder",
        email: `hb-${suffix}@test.local`,
        phoneE164: "+919441714975",
        college: "SNIST",
        academicYear: "3",
        rollNumber: "24311A0599",
        isLead: true,
      },
    });
    memberId = member.id;

    const issued = issueOpaqueQrToken();
    rawFoodToken = issued.rawToken;
    await prisma.qrToken.create({
      data: {
        id: issued.qrTokenId,
        teamId,
        eventId: hk.id,
        purpose: QrPurpose.FOOD_COUPON,
        tokenHash: issued.tokenHash,
      },
    });
  });

  afterAll(async () => {
    await prisma.couponRedemption.deleteMany({ where: { teamId } });
    await prisma.qrToken.deleteMany({ where: { teamId } });
    await prisma.team.deleteMany({ where: { id: teamId } });
    try {
      await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    } catch {
      // Users referenced by append-only audit_logs cannot be deleted (ON DELETE SET NULL trigger).
    }
    await prisma.$disconnect();
  });

  it("allows exactly ONE redemption when two scanners submit simultaneously", async () => {
    const results = await Promise.allSettled([
      redeemFoodCoupon({
        rawToken: rawFoodToken,
        memberId,
        mealId,
        session: volunteer1,
        ctx: { ip: "127.0.0.1", ipHash: `v1-${suffix}` },
      }),
      redeemFoodCoupon({
        rawToken: rawFoodToken,
        memberId,
        mealId,
        session: volunteer2,
        ctx: { ip: "127.0.0.2", ipHash: `v2-${suffix}` },
      }),
    ]);

    const successes = results.filter((r) => r.status === "fulfilled");
    const conflicts = results.filter(
      (r) => r.status === "rejected" && (r.reason as { code?: string })?.code === "COUPON_ALREADY_REDEEMED",
    );
    expect(successes).toHaveLength(1);
    expect(conflicts).toHaveLength(1);

    const dbCount = await prisma.couponRedemption.count({ where: { memberId, mealId } });
    expect(dbCount).toBe(1);
  });
});
