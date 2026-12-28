import { describe, expect, it } from "vitest";
import { UserRole } from "@prisma/client";
import { DESK_ROLES } from "@/modules/checkin/service";
import { commitCheckInSchema, redeemCouponSchema } from "@/modules/checkin/schemas";

describe("registration desk RBAC & schemas", () => {
  it("allows only VOLUNTEER, ORGANISER, and SUPER_ADMIN at the desk", () => {
    expect(DESK_ROLES).toContain(UserRole.VOLUNTEER);
    expect(DESK_ROLES).toContain(UserRole.ORGANISER);
    expect(DESK_ROLES).toContain(UserRole.SUPER_ADMIN);
    expect(DESK_ROLES).not.toContain(UserRole.STUDENT);
  });

  it("validates check-in and coupon payloads strictly", () => {
    const valid = commitCheckInSchema.safeParse({
      token: "ns27.11111111-1111-4111-8111-111111111111.abcdef",
      memberIds: ["11111111-1111-4111-8111-111111111111"],
      checkpoint: "REGISTRATION_DESK",
    });
    expect(valid.success).toBe(true);

    expect(
      redeemCouponSchema.safeParse({
        token: "ns27.11111111-1111-4111-8111-111111111111.abcdef",
        memberId: "11111111-1111-4111-8111-111111111111",
        mealId: "22222222-2222-4222-8222-222222222222",
      }).success,
    ).toBe(true);

    expect(
      redeemCouponSchema.safeParse({
        token: "ns27.abc.def",
        memberId: "not-a-uuid",
        mealId: "22222222-2222-4222-8222-222222222222",
        override: true,
      }).success,
    ).toBe(false);
  });
});
