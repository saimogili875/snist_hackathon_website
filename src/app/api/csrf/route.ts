import { NextResponse } from "next/server";
import { CSRF_COOKIE_NAME, createCsrfToken } from "@/lib/csrf";
import { generateOpaqueToken } from "@/lib/crypto";

export async function GET(request: Request) {
  const cookieHeader = request.headers.get("cookie") ?? "";
  const existingMatch = cookieHeader.match(new RegExp(`(?:^|;\\s*)${CSRF_COOKIE_NAME}=([^;]+)`));
  const binding = existingMatch?.[1] ?? generateOpaqueToken(16);
  const csrfToken = createCsrfToken(binding);

  const response = NextResponse.json({ csrfToken }, { status: 200 });
  if (!existingMatch) {
    response.cookies.set(CSRF_COOKIE_NAME, binding, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24,
    });
  }
  response.headers.set("Cache-Control", "no-store");
  return response;
}
