import { cookies } from "next/headers";
import type { NextResponse } from "next/server";
import type { UserRole } from "@prisma/client";
import { db } from "@/lib/db";
import { generateOpaqueToken, sha256Hex } from "@/lib/crypto";

export const SESSION_COOKIE_NAME = "ns27_session";
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

export interface AuthSession {
  sessionId: string;
  userId: string;
  email: string;
  role: UserRole;
  csrfSecret: string;
  expiresAt: Date;
}

export function extractCookieValue(cookieHeader: string | null, name: string): string | null {
  if (!cookieHeader) return null;
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = cookieHeader.match(new RegExp(`(?:^|;\\s*)${escaped}=([^;]+)`));
  if (!match?.[1]) return null;
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return null;
  }
}

export function setSessionCookie(response: NextResponse, rawToken: string, expiresAt: Date): void {
  response.cookies.set(SESSION_COOKIE_NAME, rawToken, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax", // Preserves cookie on top-level Google OAuth GET callback; CSRF enforced separately.
    path: "/",
    expires: expiresAt,
  });
}

export function clearSessionCookie(response: NextResponse): void {
  response.cookies.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
}

/**
 * Create a brand-new server-side session and revoke any previous session token
 * carried by the request (session rotation at login/registration).
 */
export async function createRotatedSession(params: {
  userId: string;
  previousRawToken?: string | null;
  ipHash?: string;
  userAgent?: string;
}): Promise<{ rawToken: string; expiresAt: Date; sessionId: string; csrfSecret: string }> {
  const rawToken = generateOpaqueToken(32);
  const tokenHash = sha256Hex(rawToken);
  const csrfSecret = generateOpaqueToken(24);
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);

  const session = await db.$transaction(async (tx) => {
    if (params.previousRawToken) {
      await tx.session.updateMany({
        where: {
          tokenHash: sha256Hex(params.previousRawToken),
          revokedAt: null,
        },
        data: { revokedAt: new Date() },
      });
    }

    return tx.session.create({
      data: {
        userId: params.userId,
        tokenHash,
        csrfSecret,
        ipHash: params.ipHash,
        userAgent: params.userAgent?.slice(0, 512),
        expiresAt,
      },
      select: { id: true, csrfSecret: true, expiresAt: true },
    });
  });

  return {
    rawToken,
    sessionId: session.id,
    csrfSecret: session.csrfSecret,
    expiresAt: session.expiresAt,
  };
}

export async function getSessionFromRawToken(rawToken: string | null): Promise<AuthSession | null> {
  if (!rawToken || rawToken.length < 20) return null;
  const tokenHash = sha256Hex(rawToken);

  const session = await db.session.findUnique({
    where: { tokenHash },
    include: {
      user: {
        select: { id: true, email: true, role: true, isActive: true },
      },
    },
  });

  if (!session) return null;
  if (session.revokedAt) return null;
  if (session.expiresAt.getTime() <= Date.now()) return null;
  if (!session.user.isActive) return null;

  return {
    sessionId: session.id,
    userId: session.user.id,
    email: session.user.email,
    role: session.user.role,
    csrfSecret: session.csrfSecret,
    expiresAt: session.expiresAt,
  };
}

export async function getSessionFromRequest(request: Request): Promise<AuthSession | null> {
  const rawToken = extractCookieValue(request.headers.get("cookie"), SESSION_COOKIE_NAME);
  return getSessionFromRawToken(rawToken);
}

/**
 * Helper for Next.js Server Components.
 */
export async function getServerSession(): Promise<AuthSession | null> {
  const cookieStore = await cookies();
  const rawToken = cookieStore.get(SESSION_COOKIE_NAME)?.value ?? null;
  return getSessionFromRawToken(rawToken);
}

export async function revokeSessionByRawToken(rawToken: string | null): Promise<void> {
  if (!rawToken) return;
  await db.session.updateMany({
    where: { tokenHash: sha256Hex(rawToken), revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

export async function revokeAllUserSessions(userId: string): Promise<number> {
  const res = await db.session.updateMany({
    where: { userId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  return res.count;
}
