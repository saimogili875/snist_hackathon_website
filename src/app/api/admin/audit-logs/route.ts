import { NextResponse } from "next/server";
import { UserRole } from "@prisma/client";
import { handleApiError } from "@/lib/http";
import { requireRole } from "@/modules/auth/guards";
import { listAuditLogs } from "@/modules/admin/service";

export async function GET(request: Request) {
  try {
    await requireRole(request, [UserRole.SUPER_ADMIN]);
    const url = new URL(request.url);
    const limit = Number.parseInt(url.searchParams.get("limit") ?? "100", 10);
    const logs = await listAuditLogs(Number.isFinite(limit) ? limit : 100);
    return NextResponse.json({ logs }, { status: 200, headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return handleApiError(err, request.headers.get("x-request-id") ?? undefined);
  }
}
