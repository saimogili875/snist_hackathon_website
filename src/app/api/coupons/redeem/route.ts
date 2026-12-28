import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/http";
import { requireCsrf, requireRole } from "@/modules/auth/guards";
import { buildRequestContext } from "@/modules/auth/request-context";
import { redeemCouponSchema } from "@/modules/checkin/schemas";
import { DESK_ROLES, redeemFoodCoupon } from "@/modules/checkin/service";

export async function POST(request: Request) {
  try {
    requireCsrf(request);
    const session = await requireRole(request, DESK_ROLES);
    const body = redeemCouponSchema.parse(await request.json());
    const result = await redeemFoodCoupon({
      rawToken: body.token,
      memberId: body.memberId,
      mealId: body.mealId,
      session,
      ctx: buildRequestContext(request),
    });
    return NextResponse.json(result, { status: 200 });
  } catch (err) {
    return handleApiError(err, request.headers.get("x-request-id") ?? undefined);
  }
}
