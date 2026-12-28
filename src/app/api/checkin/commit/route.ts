import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/http";
import { requireCsrf, requireRole } from "@/modules/auth/guards";
import { buildRequestContext } from "@/modules/auth/request-context";
import { commitCheckInSchema } from "@/modules/checkin/schemas";
import { DESK_ROLES, commitCheckIns } from "@/modules/checkin/service";

export async function POST(request: Request) {
  try {
    requireCsrf(request);
    const session = await requireRole(request, DESK_ROLES);
    const body = commitCheckInSchema.parse(await request.json());
    const result = await commitCheckIns({
      rawToken: body.token,
      memberIds: body.memberIds,
      checkpoint: body.checkpoint,
      session,
      ctx: buildRequestContext(request),
    });
    return NextResponse.json(result, { status: 200 });
  } catch (err) {
    return handleApiError(err, request.headers.get("x-request-id") ?? undefined);
  }
}
