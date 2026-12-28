import { NextResponse } from "next/server";
import { getClientIpHash, handleApiError } from "@/lib/http";
import { requireCsrf } from "@/modules/auth/guards";
import { getSessionFromRequest } from "@/modules/auth/session";
import { chatbotRequestSchema } from "@/modules/chatbot/schemas";
import { answerStudentDoubt } from "@/modules/chatbot/service";

export async function POST(request: Request) {
  try {
    requireCsrf(request);
    const body = chatbotRequestSchema.parse(await request.json());
    const session = await getSessionFromRequest(request);
    const result = await answerStudentDoubt({
      message: body.message,
      ipHash: getClientIpHash(request),
      session,
    });
    return NextResponse.json(result, { status: 200, headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return handleApiError(err, request.headers.get("x-request-id") ?? undefined);
  }
}
