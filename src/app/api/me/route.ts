import { NextResponse } from "next/server";
import { normalizeEmail } from "@/lib/crypto";
import { db } from "@/lib/db";
import { handleApiError } from "@/lib/http";
import { requireAuth } from "@/modules/auth/guards";

export async function GET(request: Request) {
  try {
    const session = await requireAuth(request);
    const email = normalizeEmail(session.email);
    const teams = await db.team.findMany({
      where: {
        OR: [{ leaderUserId: session.userId }, { members: { some: { email } } }],
      },
      select: {
        id: true,
        code: true,
        name: true,
        status: true,
        event: { select: { slug: true, type: true, name: true, displayOrder: true } },
      },
      orderBy: { createdAt: "asc" },
    });

    return NextResponse.json(
      {
        user: { id: session.userId, email: session.email, role: session.role },
        teams,
      },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    return handleApiError(err, request.headers.get("x-request-id") ?? undefined);
  }
}
