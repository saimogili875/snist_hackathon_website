import { NextResponse } from "next/server";
import { UserRole } from "@prisma/client";
import { z } from "zod";
import { AppError } from "@/lib/errors";
import { getClientIp, getClientIpHash, handleApiError } from "@/lib/http";
import { requireRole, requireCsrf } from "@/modules/auth/guards";
import { adminReviewPaymentSchema } from "@/modules/payments/schemas";
import { reviewUpiPayment } from "@/modules/payments/service";

const uuidSchema = z.string().uuid();

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const session = await requireRole(request, [UserRole.SUPER_ADMIN]);
    requireCsrf(request);

    const { id } = await context.params;
    if (!uuidSchema.safeParse(id).success) {
      throw new AppError(400, "INVALID_SUBMISSION_ID", "Invalid payment submission ID.");
    }

    const rawBody = await request.json().catch(() => {
      throw new AppError(400, "INVALID_JSON", "Invalid JSON body.");
    });
    const body = adminReviewPaymentSchema.parse(rawBody);
    const result = await reviewUpiPayment({
      submissionId: id,
      action: body.action,
      reason: body.reason,
      session,
      ctx: {
        ip: getClientIp(request),
        ipHash: getClientIpHash(request),
        requestId: request.headers.get("x-request-id") ?? undefined,
      },
    });

    return NextResponse.json(result, { status: 200, headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return handleApiError(err, request.headers.get("x-request-id") ?? undefined);
  }
}
