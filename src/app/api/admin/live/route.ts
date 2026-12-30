import { NextResponse } from "next/server";
import { UserRole } from "@prisma/client";
import { handleApiError } from "@/lib/http";
import { requireRole } from "@/modules/auth/guards";
import { adminLiveRecordsQuerySchema } from "@/modules/admin/schemas";
import { listAdminLiveRecords } from "@/modules/admin/service";

export async function GET(request: Request) {
  try {
    await requireRole(request, [UserRole.SUPER_ADMIN]);
    const url = new URL(request.url);
    const parsed = adminLiveRecordsQuerySchema.parse(
      Object.fromEntries(url.searchParams.entries()),
    );
    const data = await listAdminLiveRecords(parsed);
    return NextResponse.json(data, { status: 200, headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return handleApiError(err, request.headers.get("x-request-id") ?? undefined);
  }
}
