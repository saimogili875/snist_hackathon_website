import { NextResponse } from "next/server";
import { UserRole } from "@prisma/client";
import { handleApiError } from "@/lib/http";
import { requireCsrf, requireRole } from "@/modules/auth/guards";
import { buildRequestContext } from "@/modules/auth/request-context";
import { uuidParamSchema } from "@/modules/admin/schemas";
import { writeAuditLog } from "@/modules/admin/audit";
import { reconcileSingleOrderById } from "@/modules/payments/reconcile";

export async function POST(
  request: Request,
  context: { params: Promise<{ orderId: string }> },
) {
  try {
    requireCsrf(request);
    const session = await requireRole(request, [UserRole.SUPER_ADMIN]);
    const { orderId } = await context.params;
    const validId = uuidParamSchema.parse(orderId);
    const result = await reconcileSingleOrderById(validId);
    await writeAuditLog({
      session,
      action: "ADMIN_ORDER_RECONCILED",
      targetType: "Order",
      targetId: validId,
      after: result,
      ctx: buildRequestContext(request),
    });
    return NextResponse.json({ ok: true, ...result }, { status: 200 });
  } catch (err) {
    return handleApiError(err, request.headers.get("x-request-id") ?? undefined);
  }
}
