import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/http";
import { processRazorpayWebhook } from "@/modules/payments/webhook";

// Webhooks do NOT use session cookies or CSRF; authenticity is verified via HMAC on raw bytes.
export async function POST(request: Request) {
  try {
    const rawBody = await request.text();
    const signature = request.headers.get("x-razorpay-signature");
    const eventIdHeader = request.headers.get("x-razorpay-event-id");
    const result = await processRazorpayWebhook({
      rawBody,
      signature,
      eventIdHeader,
    });
    return NextResponse.json(result, { status: 200 });
  } catch (err) {
    return handleApiError(err, request.headers.get("x-request-id") ?? undefined);
  }
}
