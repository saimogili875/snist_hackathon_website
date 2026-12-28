import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/http";
import { GOOGLE_OAUTH_COOKIE_NAME, startGoogleOAuth } from "@/modules/auth/service";

export async function GET(request: Request) {
  try {
    const { authorizationUrl, signedCookieValue } = startGoogleOAuth();
    const response = NextResponse.redirect(authorizationUrl);
    response.cookies.set(GOOGLE_OAUTH_COOKIE_NAME, signedCookieValue, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 600,
    });
    response.headers.set("Cache-Control", "no-store");
    return response;
  } catch (err) {
    return handleApiError(err, request.headers.get("x-request-id") ?? undefined);
  }
}
