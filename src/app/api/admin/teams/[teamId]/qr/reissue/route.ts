import { NextResponse } from "next/server";
import { UserRole } from "@prisma/client";
import { handleApiError } from "@/lib/http";
import { requireCsrf, requireRole } from "@/modules/auth/guards";
import { buildRequestContext } from "@/modules/auth/request-context";
import { adminQrReissueSchema, uuidParamSchema } from "@/modules/admin/schemas";
import { reissueTeamQr } from "@/modules/admin/service";

export async function POST(
  request: Request,
  context: { params: Promise<{ teamId: string }> },
) {
  try {
    requireCsrf(request);
    const session = await requireRole(request, [UserRole.SUPER_ADMIN]);
    const { teamId } = await context.params;
    const validId = uuidParamSchema.parse(teamId);
    const body = adminQrReissueSchema.parse(await request.json());
    const result = await reissueTeamQr({
      teamId: validId,
      purpose: body.purpose,
      reason: body.reason,
      session,
      ctx: buildRequestContext(request),
    });
    return NextResponse.json({ ok: true, ...result }, { status: 200 });
  } catch (err) {
    return handleApiError(err, request.headers.get("x-request-id") ?? undefined);
  }
}
