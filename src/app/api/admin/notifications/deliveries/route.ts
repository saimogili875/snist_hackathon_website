import { NextResponse } from "next/server";
import { UserRole } from "@prisma/client";
import { db } from "@/lib/db";
import { handleApiError } from "@/lib/http";
import { requireRole } from "@/modules/auth/guards";

export async function GET(request: Request) {
  try {
    await requireRole(request, [UserRole.SUPER_ADMIN]);
    const deliveries = await db.notificationDelivery.findMany({
      take: 200,
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        channel: true,
        purpose: true,
        recipientMasked: true,
        templateName: true,
        status: true,
        attempts: true,
        providerMessageId: true,
        lastError: true,
        scheduledFor: true,
        sentAt: true,
        deliveredAt: true,
        failedAt: true,
        team: { select: { code: true, name: true } },
      },
    });
    return NextResponse.json({ deliveries }, { status: 200, headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return handleApiError(err, request.headers.get("x-request-id") ?? undefined);
  }
}
