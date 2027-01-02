import { NextResponse } from "next/server";
import { UserRole } from "@prisma/client";
import { AppError } from "@/lib/errors";
import { handleApiError } from "@/lib/http";
import { requireCsrf } from "@/modules/auth/guards";
import { loginSchema } from "@/modules/auth/schemas";
import { loginWithPassword, logoutSession, resolveDefaultRedirectForUser } from "@/modules/auth/service";
import { setSessionCookie } from "@/modules/auth/session";
import { buildRequestContext } from "@/modules/auth/request-context";

export async function POST(request: Request) {
  try {
    requireCsrf(request);
    const body = loginSchema.parse(await request.json());
    const result = await loginWithPassword(body, buildRequestContext(request));

    if (body.portal === "admin" && result.user.role !== UserRole.SUPER_ADMIN) {
      await logoutSession(result.rawSessionToken);
      throw new AppError(403, "FORBIDDEN_PORTAL", "This portal is restricted to Super Admin accounts.");
    }
    if (
      body.portal === "desk" &&
      result.user.role !== UserRole.VOLUNTEER &&
      result.user.role !== UserRole.ORGANISER
    ) {
      await logoutSession(result.rawSessionToken);
      throw new AppError(403, "FORBIDDEN_PORTAL", "This portal is restricted to Volunteer Desk accounts.");
    }

    const redirectTo =
      body.portal === "admin"
        ? "/admin"
        : body.portal === "desk"
          ? "/desk"
          : await resolveDefaultRedirectForUser(result.user.id, result.user.role);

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
