import { NextResponse } from "next/server";
import { getEnv } from "@/lib/env";
import { handleApiError } from "@/lib/http";
import { processWhatsAppWebhook } from "@/modules/notifications/service";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const mode = url.searchParams.get("hub.mode");
  const token = url.searchParams.get("hub.verify_token");
  const challenge = url.searchParams.get("hub.challenge");
  const expected = getEnv().WHATSAPP_WEBHOOK_VERIFY_TOKEN;

  if (mode === "subscribe" && expected && token === expected && challenge) {
    return new NextResponse(challenge, { status: 200 });
  }
  return NextResponse.json({ error: "Forbidden" }, { status: 403 });
}

export async function POST(request: Request) {
  try {
    const rawBody = await request.text();
    const signature = request.headers.get("x-hub-signature-256");
    const result = await processWhatsAppWebhook(rawBody, signature);
    return NextResponse.json(result, { status: 200 });
  } catch (err) {
    return handleApiError(err, request.headers.get("x-request-id") ?? undefined);
  }
}
