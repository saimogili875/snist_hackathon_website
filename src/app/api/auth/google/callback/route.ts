import { NextResponse } from "next/server";
import { getEnv } from "@/lib/env";
import { GOOGLE_OAUTH_COOKIE_NAME, completeGoogleOAuth } from "@/modules/auth/service";
import { extractCookieValue, setSessionCookie } from "@/modules/auth/session";
import { buildRequestContext } from "@/modules/auth/request-context";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const appUrl = getEnv().APP_URL;

  const clearOAuthCookie = (res: NextResponse) => {
    res.cookies.set(GOOGLE_OAUTH_COOKIE_NAME, "", {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 0,
    });
  };

  if (!code || !state) {
    const res = NextResponse.redirect(new URL("/auth/login?error=google_cancelled", appUrl));
    clearOAuthCookie(res);
    return res;
  }

  try {
    const result = await completeGoogleOAuth({
      code,
      state,
      signedCookieValue: extractCookieValue(request.headers.get("cookie"), GOOGLE_OAUTH_COOKIE_NAME),
      ctx: buildRequestContext(request),
    });

    const res = NextResponse.redirect(new URL(result.redirectTo, appUrl));
    clearOAuthCookie(res);
    if (result.outcome === "AUTHENTICATED") {
      setSessionCookie(res, result.rawSessionToken, result.expiresAt);
    }
    res.headers.set("Cache-Control", "no-store");
    return res;
  } catch {
    const res = NextResponse.redirect(new URL("/auth/login?error=google_failed", appUrl));
    clearOAuthCookie(res);
    return res;
  }
}
