import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/http";
import { requireCsrf } from "@/modules/auth/guards";
import { logoutSession } from "@/modules/auth/service";
import {
  SESSION_COOKIE_NAME,
  clearSessionCookie,
  extractCookieValue,
} from "@/modules/auth/session";

export async function POST(request: Request) {
  try {
    requireCsrf(request);
    const rawToken = extractCookieValue(request.headers.get("cookie"), SESSION_COOKIE_NAME);
    await logoutSession(rawToken);
    const response = NextResponse.json({ ok: true }, { status: 200 });
    clearSessionCookie(response);
    return response;
  } catch (err) {
    return handleApiError(err, request.headers.get("x-request-id") ?? undefined);
  }
}
