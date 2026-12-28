import { OrderStatus, PaymentVerifiedVia } from "@prisma/client";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { getRazorpayProvider } from "@/providers/razorpay";
import { settleCapturedPayment } from "@/modules/payments/settlement";

/**
 * Reconciles pending orders against Razorpay API in case a webhook was delayed or missed.
 */
export async function reconcilePendingOrders(limit = 50): Promise<{
  checked: number;
  captured: number;
  mismatched: number;
}> {
  const provider = getRazorpayProvider();
  const pendingOrders = await db.order.findMany({
    where: {
      status: { in: [OrderStatus.CREATED, OrderStatus.ATTEMPTED] },
    },
    orderBy: { createdAt: "asc" },
    take: limit,
  });

  let captured = 0;
  let mismatched = 0;

  for (const order of pendingOrders) {
    try {
      const payments = await provider.fetchOrderPayments(order.razorpayOrderId);
      for (const p of payments) {
        if (p.status === "captured") {
          const result = await settleCapturedPayment({
            razorpayOrderId: p.orderId,
            razorpayPaymentId: p.id,
            amountPaise: p.amountPaise,
            currency: p.currency,
            method: p.method,
            verifiedVia: PaymentVerifiedVia.RECONCILIATION,
          });
          if (result.outcome === "CAPTURED") captured++;
          if (result.outcome === "MISMATCH") mismatched++;
        }
      }

      await db.order.updateMany({
        where: { id: order.id, status: { in: [OrderStatus.CREATED, OrderStatus.ATTEMPTED] } },
        data: { reconciledAt: new Date() },
      });
    } catch (err) {
      logger.error("Failed reconciling order", {
        orderId: order.id,
        err: err instanceof Error ? err : new Error("Unknown error"),
      });
    }
  }

  return { checked: pendingOrders.length, captured, mismatched };
}

export async function reconcileSingleOrderById(orderId: string) {
  const order = await db.order.findUnique({ where: { id: orderId } });
  if (!order) return { checked: false, outcome: "ORDER_NOT_FOUND" as const };

  const payments = await getRazorpayProvider().fetchOrderPayments(order.razorpayOrderId);
  const captured = payments.find((p) => p.status === "captured");
  if (!captured) {
    await db.order.update({ where: { id: order.id }, data: { reconciledAt: new Date() } });
    return { checked: true, outcome: "NO_CAPTURED_PAYMENT" as const };
  }

  const res = await settleCapturedPayment({
    razorpayOrderId: captured.orderId,
    razorpayPaymentId: captured.id,
    amountPaise: captured.amountPaise,
    currency: captured.currency,
    method: captured.method,
    verifiedVia: PaymentVerifiedVia.RECONCILIATION,
  });

  return { checked: true, outcome: res.outcome };
}
