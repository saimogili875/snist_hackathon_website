import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/http";
import { requireAuth, requireCsrf } from "@/modules/auth/guards";
import { withdrawConsentSchema } from "@/modules/auth/schemas";
import { withdrawUserConsent } from "@/modules/auth/service";

export async function POST(request: Request) {
  try {
    requireCsrf(request);
    const session = await requireAuth(request);
    const body = withdrawConsentSchema.parse(await request.json());
    const result = await withdrawUserConsent(session, body.channel, body.purpose);
    return NextResponse.json({ ok: true, ...result }, { status: 200 });
  } catch (err) {
    return handleApiError(err, request.headers.get("x-request-id") ?? undefined);
  }
}
