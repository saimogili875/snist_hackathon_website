import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/http";
import { requireCsrf } from "@/modules/auth/guards";
import { resetPasswordSchema } from "@/modules/auth/schemas";
import { resetPasswordWithOtp } from "@/modules/auth/service";
import { clearSessionCookie } from "@/modules/auth/session";
import { buildRequestContext } from "@/modules/auth/request-context";

export async function POST(request: Request) {
  try {
    requireCsrf(request);
    const body = resetPasswordSchema.parse(await request.json());
    const result = await resetPasswordWithOtp(body, buildRequestContext(request));
    const response = NextResponse.json(result, { status: 200 });
    clearSessionCookie(response);
    return response;
  } catch (err) {
    return handleApiError(err, request.headers.get("x-request-id") ?? undefined);
  }
}
