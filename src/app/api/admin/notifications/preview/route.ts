import { NextResponse } from "next/server";
import { UserRole } from "@prisma/client";
import { handleApiError } from "@/lib/http";
import { requireCsrf, requireRole } from "@/modules/auth/guards";
import { previewCampaignSchema } from "@/modules/notifications/schemas";
import { previewCampaign } from "@/modules/notifications/service";

export async function POST(request: Request) {
  try {
    requireCsrf(request);
    await requireRole(request, [UserRole.SUPER_ADMIN]);
    const body = previewCampaignSchema.parse(await request.json());
    const preview = await previewCampaign(body);
    return NextResponse.json(preview, { status: 200, headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return handleApiError(err, request.headers.get("x-request-id") ?? undefined);
  }
}
