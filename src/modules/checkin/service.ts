import { Prisma, QrPurpose, TeamStatus, UserRole } from "@prisma/client";
import { db } from "@/lib/db";
import { maskPhone } from "@/lib/crypto";
import { AppError } from "@/lib/errors";
import { enforceRateLimit } from "@/lib/rate-limit";
import type { AuthSession } from "@/modules/auth/session";
import type { RequestContext } from "@/modules/auth/service";
import { verifyOpaqueQrTokenFormat } from "@/modules/checkin/qr-token";

export const DESK_ROLES: readonly UserRole[] = [
  UserRole.VOLUNTEER,
  UserRole.ORGANISER,
  UserRole.SUPER_ADMIN,
];

async function findActiveQr(rawToken: string, expectedPurpose: QrPurpose) {
  const verified = verifyOpaqueQrTokenFormat(rawToken);
  if (!verified.valid || !verified.tokenHash) {
    throw new AppError(400, "QR_INVALID", "QR code is invalid or corrupted.");
  }

  const qr = await db.qrToken.findUnique({
    where: { tokenHash: verified.tokenHash },
    include: {
      team: {
        include: {
          event: { select: { id: true, name: true, slug: true } },
          members: { orderBy: [{ isLead: "desc" }, { createdAt: "asc" }] },
        },
      },
    },
  });

  if (!qr) {
    throw new AppError(404, "QR_NOT_FOUND", "QR code not recognized.");
  }
  if (qr.revokedAt) {
    throw new AppError(409, "QR_REVOKED", "This QR code has been revoked. Ask the team to use their reissued QR.");
  }
  if (qr.expiresAt && qr.expiresAt.getTime() <= Date.now()) {
    throw new AppError(410, "QR_EXPIRED", "This QR code has expired.");
  }
  if (qr.purpose !== expectedPurpose) {
    throw new AppError(400, "QR_WRONG_PURPOSE", `This QR is for ${qr.purpose}, not ${expectedPurpose}.`);
  }

  return qr;
}

export async function resolveRegistrationQr(
  rawToken: string,
  session: AuthSession,
  checkpoint = "REGISTRATION_DESK",
) {
  await enforceRateLimit({
    scope: "qr_scan_user",
    key: session.userId,
    maxRequests: 120,
    windowSeconds: 60,
  });

  const qr = await findActiveQr(rawToken, QrPurpose.REGISTRATION);
  const existingCheckIns = await db.checkIn.findMany({
    where: { teamId: qr.teamId, checkpoint },
    select: { memberId: true, checkedInAt: true },
  });
  const checkedInMap = new Map(existingCheckIns.map((c) => [c.memberId, c.checkedInAt.toISOString()]));

  return {
    qrTokenId: qr.id,
    checkpoint,
    team: {
      id: qr.team.id,
      code: qr.team.code,
      name: qr.team.name,
      status: qr.team.status,
      eventName: qr.team.event.name,
      eligibleForCheckIn: qr.team.status === TeamStatus.PAID || session.role === UserRole.SUPER_ADMIN,
    },
    members: qr.team.members.map((m) => ({
      id: m.id,
      name: m.name,
      rollNumber: m.rollNumber,
      college: m.college,
      phoneMasked: maskPhone(m.phoneE164),
      isLead: m.isLead,
      checkedInAt: checkedInMap.get(m.id) ?? null,
    })),
  };
}

export async function commitCheckIns(params: {
  rawToken: string;
  memberIds: string[];
  checkpoint: string;
  session: AuthSession;
  ctx: RequestContext;
}) {
  await enforceRateLimit({
    scope: "qr_commit_user",
    key: params.session.userId,
    maxRequests: 60,
    windowSeconds: 60,
  });

  const qr = await findActiveQr(params.rawToken, QrPurpose.REGISTRATION);

  if (qr.team.status !== TeamStatus.PAID && params.session.role !== UserRole.SUPER_ADMIN) {
    throw new AppError(
      409,
      "PAYMENT_REQUIRED",
      "Team payment is not confirmed. Escalate to a Super Admin for override.",
    );
  }

  const validMemberIds = new Set(qr.team.members.map((m) => m.id));
  for (const id of params.memberIds) {
    if (!validMemberIds.has(id)) {
      throw new AppError(400, "MEMBER_NOT_IN_TEAM", "Selected member does not belong to this team.");
    }
  }

  const uniqueMemberIds = [...new Set(params.memberIds)];
  let newlyCheckedIn = 0;

  await db.$transaction(async (tx) => {
    for (const memberId of uniqueMemberIds) {
      try {
        await tx.checkIn.create({
          data: {
            teamId: qr.teamId,
            memberId,
            eventId: qr.eventId,
            checkpoint: params.checkpoint,
            qrTokenId: qr.id,
            scannedById: params.session.userId,
          },
        });
        newlyCheckedIn += 1;
      } catch (err) {
        // Idempotent duplicate check-in handling via unique(member_id, checkpoint)
        if (!(err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002")) {
          throw err;
        }
      }
    }

    await tx.auditLog.create({
      data: {
        actorUserId: params.session.userId,
        actorRole: params.session.role,
        action: "DESK_CHECKIN_COMMITTED",
        targetType: "Team",
        targetId: qr.teamId,
        afterJson: {
          checkpoint: params.checkpoint,
          requestedCount: uniqueMemberIds.length,
          newlyCheckedIn,
        },
        ip: params.ctx.ip,
        requestId: params.ctx.requestId,
      },
    });
  });

  return {
    ok: true,
    teamCode: qr.team.code,
    checkpoint: params.checkpoint,
    newlyCheckedIn,
    alreadyCheckedIn: uniqueMemberIds.length - newlyCheckedIn,
  };
}

export async function resolveFoodCouponQr(rawToken: string, session: AuthSession) {
  await enforceRateLimit({
    scope: "coupon_scan_user",
    key: session.userId,
    maxRequests: 120,
    windowSeconds: 60,
  });

  const qr = await findActiveQr(rawToken, QrPurpose.FOOD_COUPON);
  if (qr.team.status !== TeamStatus.PAID) {
    throw new AppError(409, "PAYMENT_REQUIRED", "Food coupons are valid only for confirmed paid teams.");
  }

  const [meals, redemptions] = await Promise.all([
    db.meal.findMany({
      where: { eventId: qr.eventId, isActive: true },
      orderBy: { displayOrder: "asc" },
    }),
    db.couponRedemption.findMany({
      where: { teamId: qr.teamId },
      select: { memberId: true, mealId: true, redeemedAt: true },
    }),
  ]);

  const redeemedKey = new Map(
    redemptions.map((r) => [`${r.memberId}:${r.mealId}`, r.redeemedAt.toISOString()]),
  );

  return {
    team: { id: qr.team.id, code: qr.team.code, name: qr.team.name, status: qr.team.status },
    meals: meals.map((meal) => ({
      id: meal.id,
      code: meal.code,
      name: meal.name,
      startsAt: meal.startsAt.toISOString(),
      endsAt: meal.endsAt.toISOString(),
    })),
    members: qr.team.members.map((m) => ({
      id: m.id,
      name: m.name,
      rollNumber: m.rollNumber,
      redemptions: Object.fromEntries(
        meals.map((meal) => [meal.id, redeemedKey.get(`${m.id}:${meal.id}`) ?? null]),
      ),
    })),
  };
}

/**
 * Atomically redeems a single-use food coupon for (memberId, mealId).
 * Database UNIQUE(member_id, meal_id) stops two scanners redeeming concurrently.
 */
export async function redeemFoodCoupon(params: {
  rawToken: string;
  memberId: string;
  mealId: string;
  session: AuthSession;
  ctx: RequestContext;
}) {
  await enforceRateLimit({
    scope: "coupon_redeem_user",
    key: params.session.userId,
    maxRequests: 120,
    windowSeconds: 60,
  });

  const qr = await findActiveQr(params.rawToken, QrPurpose.FOOD_COUPON);
  if (qr.team.status !== TeamStatus.PAID) {
    throw new AppError(409, "PAYMENT_REQUIRED", "Team payment is not confirmed.");
  }

  const member = qr.team.members.find((m) => m.id === params.memberId);
  if (!member) {
    throw new AppError(400, "MEMBER_NOT_IN_TEAM", "Member does not belong to this team.");
  }

  const meal = await db.meal.findFirst({
    where: { id: params.mealId, eventId: qr.eventId, isActive: true },
  });
  if (!meal) {
    throw new AppError(404, "MEAL_NOT_FOUND", "Meal coupon is not active for this event.");
  }

  try {
    const redemption = await db.$transaction(async (tx) => {
      const created = await tx.couponRedemption.create({
        data: {
          mealId: meal.id,
          memberId: member.id,
          teamId: qr.teamId,
          qrTokenId: qr.id,
          redeemedById: params.session.userId,
        },
      });

      await tx.auditLog.create({
        data: {
          actorUserId: params.session.userId,
          actorRole: params.session.role,
          action: "FOOD_COUPON_REDEEMED",
          targetType: "CouponRedemption",
          targetId: created.id,
          afterJson: {
            teamCode: qr.team.code,
            memberId: member.id,
            mealCode: meal.code,
          },
          ip: params.ctx.ip,
          requestId: params.ctx.requestId,
        },
      });

      return created;
    });

    return {
      ok: true,
      redemptionId: redemption.id,
      teamCode: qr.team.code,
      memberName: member.name,
      mealName: meal.name,
      redeemedAt: redemption.redeemedAt.toISOString(),
    };
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      throw new AppError(
        409,
        "COUPON_ALREADY_REDEEMED",
        `${member.name} has already redeemed the coupon for ${meal.name}.`,
      );
    }
    throw err;
  }
}
