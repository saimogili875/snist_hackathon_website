import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/http";
import { requireCsrf, requireRole } from "@/modules/auth/guards";
import { qrTokenInputSchema } from "@/modules/checkin/schemas";
import { DESK_ROLES, resolveRegistrationQr } from "@/modules/checkin/service";

export async function POST(request: Request) {
  try {
    requireCsrf(request);
    const session = await requireRole(request, DESK_ROLES);
    const body = qrTokenInputSchema.parse(await request.json());
    const result = await resolveRegistrationQr(body.token, session);
    return NextResponse.json(result, { status: 200, headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return handleApiError(err, request.headers.get("x-request-id") ?? undefined);
  }
}
