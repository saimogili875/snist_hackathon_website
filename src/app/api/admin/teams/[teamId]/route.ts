import { NextResponse } from "next/server";
import { UserRole } from "@prisma/client";
import { handleApiError } from "@/lib/http";
import { requireCsrf, requireRole } from "@/modules/auth/guards";
import { buildRequestContext } from "@/modules/auth/request-context";
import { adminUpdateTeamSchema, uuidParamSchema } from "@/modules/admin/schemas";
import { getAdminTeamDetail, updateAdminTeam } from "@/modules/admin/service";

export async function GET(
  request: Request,
  context: { params: Promise<{ teamId: string }> },
) {
  try {
    await requireRole(request, [UserRole.SUPER_ADMIN]);
    const { teamId } = await context.params;
    const validId = uuidParamSchema.parse(teamId);
    const team = await getAdminTeamDetail(validId);
    return NextResponse.json({ team }, { status: 200, headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return handleApiError(err, request.headers.get("x-request-id") ?? undefined);
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ teamId: string }> },
) {
  try {
    requireCsrf(request);
    const session = await requireRole(request, [UserRole.SUPER_ADMIN]);
    const { teamId } = await context.params;
    const validId = uuidParamSchema.parse(teamId);
    const body = adminUpdateTeamSchema.parse(await request.json());
    const team = await updateAdminTeam({
      teamId: validId,
      ...body,
      session,
      ctx: buildRequestContext(request),
    });
    return NextResponse.json({ ok: true, team }, { status: 200 });
  } catch (err) {
    return handleApiError(err, request.headers.get("x-request-id") ?? undefined);
  }
}
