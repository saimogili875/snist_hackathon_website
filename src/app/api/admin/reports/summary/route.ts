import { NextResponse } from "next/server";
import { UserRole } from "@prisma/client";
import { handleApiError } from "@/lib/http";
import { requireRole } from "@/modules/auth/guards";
import { getAdminReportsSummary } from "@/modules/admin/service";

export async function GET(request: Request) {
  try {
    await requireRole(request, [UserRole.SUPER_ADMIN]);
    const summary = await getAdminReportsSummary();
    return NextResponse.json(summary, { status: 200, headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return handleApiError(err, request.headers.get("x-request-id") ?? undefined);
  }
}
