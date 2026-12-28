import { PaymentVerifiedVia, Prisma, WebhookProcessingStatus, WebhookProvider } from "@prisma/client";
import { db } from "@/lib/db";
import { sha256Hex } from "@/lib/crypto";
import { AppError } from "@/lib/errors";
import { getRazorpayProvider } from "@/providers/razorpay";
import { razorpayWebhookPayloadSchema } from "@/modules/payments/schemas";
import {
  settleCapturedPayment,
  settleFailedPayment,
  settleRefundedPayment,
} from "@/modules/payments/settlement";

/**
 * Processes a Razorpay webhook strictly in this order:
 * 1) Verify HMAC-SHA256 signature on RAW body bytes BEFORE parsing JSON.
 * 2) Parse JSON & validate schema.
 * 3) Deduplicate by (RAZORPAY, provider_event_id) in webhook_events.
 * 4) Apply monotonic transactional settlement.
 */
export async function processRazorpayWebhook(params: {
  rawBody: string;
  signature: string | null;
  eventIdHeader: string | null;
}): Promise<{ ok: true; duplicate: boolean; eventType: string }> {
  const provider = getRazorpayProvider();
  const signatureValid = provider.verifyWebhookSignature(params.rawBody, params.signature ?? "");

  if (!signatureValid) {
    throw new AppError(401, "INVALID_WEBHOOK_SIGNATURE", "Webhook signature verification failed.");
  }

  let parsedRaw: unknown;
  try {
    parsedRaw = JSON.parse(params.rawBody);
  } catch {
    throw new AppError(400, "INVALID_WEBHOOK_JSON", "Malformed webhook JSON body.");
  }

  const parsed = razorpayWebhookPayloadSchema.safeParse(parsedRaw);
  if (!parsed.success) {
    throw new AppError(400, "INVALID_WEBHOOK_PAYLOAD", "Webhook payload failed validation.");
  }

  const payload = parsed.data;
  const providerEventId = params.eventIdHeader?.trim() || sha256Hex(params.rawBody);

  // Deduplicate delivery using unique(provider, provider_event_id).
  let webhookRowId: string;
  try {
    const created = await db.webhookEvent.create({
      data: {
        provider: WebhookProvider.RAZORPAY,
        providerEventId,
        eventType: payload.event,
        signatureValid: true,
        rawBody: params.rawBody,
        payloadJson: payload as unknown as Prisma.InputJsonValue,
        processingStatus: WebhookProcessingStatus.RECEIVED,
      },
      select: { id: true },
    });
    webhookRowId = created.id;
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      return { ok: true, duplicate: true, eventType: payload.event };
    }
    throw err;
  }

  try {
    const paymentEntity = payload.payload.payment?.entity;
    const refundEntity = payload.payload.refund?.entity;

    if (
      (payload.event === "payment.captured" || payload.event === "order.paid") &&
      paymentEntity
    ) {
      await settleCapturedPayment({
        razorpayOrderId: paymentEntity.order_id,
        razorpayPaymentId: paymentEntity.id,
        amountPaise: paymentEntity.amount,
        currency: paymentEntity.currency,
        method: paymentEntity.method,
        verifiedVia: PaymentVerifiedVia.WEBHOOK,
        paidAt: payload.created_at ? new Date(payload.created_at * 1000) : new Date(),
      });
    } else if (payload.event === "payment.failed" && paymentEntity) {
      await settleFailedPayment({
        razorpayOrderId: paymentEntity.order_id,
        razorpayPaymentId: paymentEntity.id,
        amountPaise: paymentEntity.amount,
        currency: paymentEntity.currency,
        method: paymentEntity.method,
        verifiedVia: PaymentVerifiedVia.WEBHOOK,
      });
    } else if (payload.event === "refund.processed" && refundEntity) {
      await settleRefundedPayment({
        razorpayPaymentId: refundEntity.payment_id,
        refundId: refundEntity.id,
        refundAmountPaise: refundEntity.amount,
      });
    }

    await db.webhookEvent.update({
      where: { id: webhookRowId },
      data: {
        processingStatus: WebhookProcessingStatus.PROCESSED,
        processedAt: new Date(),
      },
    });
  } catch (err) {
    await db.webhookEvent.update({
      where: { id: webhookRowId },
      data: {
        processingStatus: WebhookProcessingStatus.FAILED,
        errorMessage: err instanceof Error ? err.message.slice(0, 500) : "Unknown error",
      },
    });
    throw err;
  }

  return { ok: true, duplicate: false, eventType: payload.event };
}
