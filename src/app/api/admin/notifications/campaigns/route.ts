import { NextResponse } from "next/server";
import { UserRole } from "@prisma/client";
import { handleApiError } from "@/lib/http";
import { requireCsrf, requireRole } from "@/modules/auth/guards";
import { buildRequestContext } from "@/modules/auth/request-context";
import { createConfirmedCampaignSchema } from "@/modules/notifications/schemas";
import { createConfirmedCampaign } from "@/modules/notifications/service";

export async function POST(request: Request) {
  try {
    requireCsrf(request);
    const session = await requireRole(request, [UserRole.SUPER_ADMIN]);
    const body = createConfirmedCampaignSchema.parse(await request.json());
    const result = await createConfirmedCampaign({
      name: body.name,
      templateId: body.templateId,
      channel: body.channel,
      filter: body.filter,
      session,
      ctx: buildRequestContext(request),
    });
    return NextResponse.json({ ok: true, ...result }, { status: 201 });
  } catch (err) {
    return handleApiError(err, request.headers.get("x-request-id") ?? undefined);
  }
}
