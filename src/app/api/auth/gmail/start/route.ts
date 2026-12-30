import { NextResponse } from "next/server";
import { UserRole } from "@prisma/client";
import { generateOpaqueToken, hmacSha256Hex } from "@/lib/crypto";
import { getEnv } from "@/lib/env";
import { AppError } from "@/lib/errors";
import { handleApiError } from "@/lib/http";
import { requireRole } from "@/modules/auth/guards";
import { GMAIL_SEND_SCOPE } from "@/providers/email/gmail.provider";

export const GMAIL_OAUTH_COOKIE_NAME = "ns27_gmail_oauth";

/**
 * Initiates Google OAuth 2.0 consent with `gmail.send` scope (`access_type=offline`,
 * `prompt=consent`) for a signed-in SUPER_ADMIN so an operator can obtain a
 * `GMAIL_REFRESH_TOKEN` for Gmail API email delivery.
 */
export async function GET(request: Request) {
  try {
    await requireRole(request, [UserRole.SUPER_ADMIN]);
    const env = getEnv();
    const clientId = env.GOOGLE_CLIENT_ID?.trim();
    const clientSecret = env.GOOGLE_CLIENT_SECRET?.trim();
    if (!clientId || !clientSecret) {
      throw new AppError(
        400,
        "GOOGLE_OAUTH_NOT_CONFIGURED",
        "Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET before authorizing Gmail API.",
      );
    }

    const state = generateOpaqueToken(24);
    const redirectUri = `${env.APP_URL.replace(/\/+$/, "")}/api/auth/gmail/callback`;
    const payload = Buffer.from(
      JSON.stringify({ state, exp: Date.now() + 600_000 }),
      "utf8",
    ).toString("base64url");
    const sig = hmacSha256Hex(env.SESSION_SECRET, `gmail-oauth:${payload}`);
    const signedCookieValue = `${payload}.${sig}`;

    const authUrl = new URL("https://accounts.google.com/o/oauth2/v2/auth");
    authUrl.searchParams.set("client_id", clientId);
    authUrl.searchParams.set("redirect_uri", redirectUri);
    authUrl.searchParams.set("response_type", "code");
    authUrl.searchParams.set("scope", GMAIL_SEND_SCOPE);
    authUrl.searchParams.set("access_type", "offline");
    authUrl.searchParams.set("prompt", "consent");
    authUrl.searchParams.set("login_hint", env.GMAIL_SENDER_EMAIL?.trim() || env.EMAIL_FROM);
    authUrl.searchParams.set("state", state);

    const response = NextResponse.redirect(authUrl.toString());
    response.cookies.set(GMAIL_OAUTH_COOKIE_NAME, signedCookieValue, {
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
