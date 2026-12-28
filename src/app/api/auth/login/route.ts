import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/http";
import { requireCsrf } from "@/modules/auth/guards";
import { loginSchema } from "@/modules/auth/schemas";
import { loginWithPassword, resolveDefaultRedirectForUser } from "@/modules/auth/service";
import { setSessionCookie } from "@/modules/auth/session";
import { buildRequestContext } from "@/modules/auth/request-context";

export async function POST(request: Request) {
  try {
    requireCsrf(request);
    const body = loginSchema.parse(await request.json());
    const result = await loginWithPassword(body, buildRequestContext(request));
    const redirectTo = await resolveDefaultRedirectForUser(result.user.id, result.user.role);

    const response = NextResponse.json(
      { ok: true, user: result.user, redirectTo },
      { status: 200 },
    );
    setSessionCookie(response, result.rawSessionToken, result.expiresAt);
    response.headers.set("Cache-Control", "no-store");
    return response;
  } catch (err) {
    return handleApiError(err, request.headers.get("x-request-id") ?? undefined);
  }
}
