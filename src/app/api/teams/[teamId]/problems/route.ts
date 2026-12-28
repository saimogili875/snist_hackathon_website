import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/http";
import { AppError } from "@/lib/errors";
import { requireAuth } from "@/modules/auth/guards";
import { listProblemsForTeam } from "@/modules/events/problem-lock";

const uuidSchema = z.string().uuid();

export async function GET(
  request: Request,
  context: { params: Promise<{ teamId: string }> },
) {
  try {
    const session = await requireAuth(request);
    const { teamId } = await context.params;
    if (!uuidSchema.safeParse(teamId).success) {
      throw new AppError(400, "INVALID_TEAM_ID", "Invalid team ID.");
    }
    const data = await listProblemsForTeam(teamId, session);
    return NextResponse.json(data, { status: 200, headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return handleApiError(err, request.headers.get("x-request-id") ?? undefined);
  }
}
