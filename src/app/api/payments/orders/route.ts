import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/http";
import { requireAuth, requireCsrf } from "@/modules/auth/guards";
import { buildRequestContext } from "@/modules/auth/request-context";
import { createOrderRequestSchema } from "@/modules/payments/schemas";
import { createOrReuseOrder } from "@/modules/payments/service";

export async function POST(request: Request) {
  try {
    requireCsrf(request);
    const session = await requireAuth(request);
    const body = createOrderRequestSchema.parse(await request.json());
    const order = await createOrReuseOrder(body.teamId, session, buildRequestContext(request));
    return NextResponse.json({ ok: true, order }, { status: 200, headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return handleApiError(err, request.headers.get("x-request-id") ?? undefined);
  }
}
