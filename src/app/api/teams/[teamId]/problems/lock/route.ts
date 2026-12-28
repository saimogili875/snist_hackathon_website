import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/http";
import { AppError } from "@/lib/errors";
import { requireAuth, requireCsrf } from "@/modules/auth/guards";
import { buildRequestContext } from "@/modules/auth/request-context";
import { lockProblemSchema } from "@/modules/events/schemas";
import { lockProblemStatementForTeam } from "@/modules/events/problem-lock";

const uuidSchema = z.string().uuid();

export async function POST(
  request: Request,
  context: { params: Promise<{ teamId: string }> },
) {
  try {
    requireCsrf(request);
    const session = await requireAuth(request);
    const { teamId } = await context.params;
    if (!uuidSchema.safeParse(teamId).success) {
      throw new AppError(400, "INVALID_TEAM_ID", "Invalid team ID.");
    }
    const body = lockProblemSchema.parse(await request.json());
    const locked = await lockProblemStatementForTeam({
      teamId,
      problemStatementId: body.problemStatementId,
      session,
      ctx: buildRequestContext(request),
    });
    return NextResponse.json({ ok: true, locked }, { status: 200 });
  } catch (err) {
    return handleApiError(err, request.headers.get("x-request-id") ?? undefined);
  }
}
