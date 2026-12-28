import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/http";
import { requireCsrf } from "@/modules/auth/guards";
import { verifyOtpSchema } from "@/modules/auth/schemas";
import { verifyOtpForPurpose } from "@/modules/auth/service";
import { buildRequestContext } from "@/modules/auth/request-context";

export async function POST(request: Request) {
  try {
    requireCsrf(request);
    const body = verifyOtpSchema.parse(await request.json());
    const result = await verifyOtpForPurpose(body, buildRequestContext(request));
    return NextResponse.json(result, { status: 200 });
  } catch (err) {
    return handleApiError(err, request.headers.get("x-request-id") ?? undefined);
  }
}
