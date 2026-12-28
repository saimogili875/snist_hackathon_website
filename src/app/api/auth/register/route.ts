import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/http";
import { requireCsrf } from "@/modules/auth/guards";
import { getSessionFromRequest, setSessionCookie } from "@/modules/auth/session";
import { buildRequestContext } from "@/modules/auth/request-context";
import { registerTeamSchema } from "@/modules/teams/schemas";
import { registerTeam } from "@/modules/teams/service";

export async function POST(request: Request) {
  try {
    requireCsrf(request);
    const body = registerTeamSchema.parse(await request.json());
    const currentSession = await getSessionFromRequest(request);
    const result = await registerTeam(body, currentSession, buildRequestContext(request));

    const response = NextResponse.json(
      { ok: true, team: result.team, user: result.user },
      { status: 201 },
    );
    if (result.session) {
      setSessionCookie(response, result.session.rawToken, result.session.expiresAt);
    }
    response.headers.set("Cache-Control", "no-store");
    return response;
  } catch (err) {
    return handleApiError(err, request.headers.get("x-request-id") ?? undefined);
  }
}
