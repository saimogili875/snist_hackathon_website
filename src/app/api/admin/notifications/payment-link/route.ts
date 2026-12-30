import { NextResponse } from "next/server";
import { UserRole } from "@prisma/client";
import { handleApiError } from "@/lib/http";
import { requireCsrf, requireRole } from "@/modules/auth/guards";
import { buildRequestContext } from "@/modules/auth/request-context";
import { instantPaymentLinkSchema } from "@/modules/notifications/schemas";
import { sendAdminPaymentLink } from "@/modules/notifications/service";

export async function POST(request: Request) {
  try {
    requireCsrf(request);
    const session = await requireRole(request, [UserRole.SUPER_ADMIN]);
    const body = instantPaymentLinkSchema.parse(await request.json());
    const result = await sendAdminPaymentLink({
      teamId: body.teamId,
      allPending: body.allPending,
      channel: body.channel,
      session,
      ctx: buildRequestContext(request),
    });
    return NextResponse.json({ ok: true, ...result }, { status: 200 });
  } catch (err) {
    return handleApiError(err, request.headers.get("x-request-id") ?? undefined);
  }
}
