import { NextResponse } from "next/server";
import { UserRole } from "@prisma/client";
import { hmacSha256Hex, timingSafeEqualStrings } from "@/lib/crypto";
import { getEnv } from "@/lib/env";
import { AppError } from "@/lib/errors";
import { handleApiError } from "@/lib/http";
import { requireRole } from "@/modules/auth/guards";
import { extractCookieValue } from "@/modules/auth/session";
import { GMAIL_OAUTH_COOKIE_NAME } from "@/app/api/auth/gmail/start/route";

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Handles the Google OAuth 2.0 callback for `gmail.send` authorization.
 * Exchanges the authorization code for a refresh token and displays it once
 * to the signed-in SUPER_ADMIN (never logs the token).
 */
export async function GET(request: Request) {
  const clearCookie = (res: NextResponse) => {
    res.cookies.set(GMAIL_OAUTH_COOKIE_NAME, "", {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 0,
    });
  };

  try {
    await requireRole(request, [UserRole.SUPER_ADMIN]);
    const url = new URL(request.url);
    const code = url.searchParams.get("code");
    const state = url.searchParams.get("state");
    if (!code || !state) {
      throw new AppError(400, "GMAIL_OAUTH_CANCELLED", "Google authorization was cancelled.");
    }

    const env = getEnv();
    const signedCookie = extractCookieValue(request.headers.get("cookie"), GMAIL_OAUTH_COOKIE_NAME);
    if (!signedCookie) {
      throw new AppError(400, "GMAIL_STATE_MISSING", "Gmail OAuth session expired. Try again.");
    }

    const parts = signedCookie.split(".");
    if (parts.length !== 2 || !parts[0] || !parts[1]) {
      throw new AppError(400, "GMAIL_STATE_INVALID", "Invalid Gmail OAuth state.");
    }
    const expectedSig = hmacSha256Hex(env.SESSION_SECRET, `gmail-oauth:${parts[0]}`);
    if (!timingSafeEqualStrings(parts[1], expectedSig)) {
      throw new AppError(400, "GMAIL_STATE_INVALID", "Invalid Gmail OAuth state.");
    }

    const cookieData = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8")) as {
      state: string;
      exp: number;
    };
    if (cookieData.exp <= Date.now() || !timingSafeEqualStrings(cookieData.state, state)) {
      throw new AppError(400, "GMAIL_STATE_MISMATCH", "Gmail OAuth state verification failed.");
    }

    const clientId = env.GOOGLE_CLIENT_ID?.trim() ?? "";
    const clientSecret = env.GOOGLE_CLIENT_SECRET?.trim() ?? "";
    const redirectUri = `${env.APP_URL.replace(/\/+$/, "")}/api/auth/gmail/callback`;

    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        code,
        redirect_uri: redirectUri,
        grant_type: "authorization_code",
      }),
      signal: AbortSignal.timeout(env.GMAIL_TIMEOUT_MS),
      cache: "no-store",
    });

    if (!tokenRes.ok) {
      throw new AppError(401, "GMAIL_TOKEN_EXCHANGE_FAILED", "Could not exchange authorization code.");
    }

    const tokenJson = (await tokenRes.json()) as { refresh_token?: string; scope?: string };
    const refreshToken = tokenJson.refresh_token;
    if (!refreshToken) {
      throw new AppError(
        400,
        "GMAIL_REFRESH_TOKEN_MISSING",
        "Google did not return a refresh_token. Revoke previous app access and retry /api/auth/gmail/start.",
      );
    }

    const html = `<!doctype html>
<html lang="en">
<body style="margin:0;padding:32px;background:#000;color:#F2EDE1;font-family:system-ui,sans-serif;">
  <div style="max-width:640px;margin:0 auto;border:1px solid #7D6530;background:#0B0B0A;padding:24px;">
    <h1 style="margin:0 0 12px;color:#D4AF5A;font-family:Georgia,serif;">Gmail API Authorized</h1>
    <p style="margin:0 0 16px;color:#C2B9A5;font-size:14px;">
      Copy this <code>GMAIL_REFRESH_TOKEN</code> into your Render / <code>.env</code> environment variables and set <code>EMAIL_PROVIDER=gmail_api</code>.
    </p>
    <pre style="padding:14px;background:#000;border:1px solid #4A402E;color:#E7C97C;overflow-x:auto;font-size:12px;">GMAIL_REFRESH_TOKEN=${escapeHtml(refreshToken)}</pre>
    <p style="margin:16px 0 0;color:#9E9583;font-size:12px;">Close this tab after copying. Never commit this token to git.</p>
  </div>
</body>
</html>`;

    const res = new NextResponse(html, {
      status: 200,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
      },
    });
    clearCookie(res);
    return res;
  } catch (err) {
    const res = handleApiError(err, request.headers.get("x-request-id") ?? undefined);
    clearCookie(res);
    return res;
  }
}
