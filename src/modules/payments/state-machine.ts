import { OrderStatus, TeamStatus } from "@prisma/client";

/**
 * Pure monotonic state-transition rules for payment events.
 * Prevents out-of-order or stale webhooks from ever moving a PAID (or admin-held/rejected)
 * team backwards.
 */
export function resolveTeamStatusAfterCapture(current: TeamStatus): TeamStatus {
  if (current === TeamStatus.ON_HOLD || current === TeamStatus.REJECTED || current === TeamStatus.REFUNDED) {
    // Preserve explicit admin decisions / terminal refund states.
    return current;
  }
  return TeamStatus.PAID;
}

export function resolveTeamStatusAfterFailure(current: TeamStatus): TeamStatus {
  if (
    current === TeamStatus.PAID ||
    current === TeamStatus.ON_HOLD ||
    current === TeamStatus.REJECTED ||
    current === TeamStatus.REFUNDED
  ) {
    // Never downgrade a paid or admin-reviewed team on a late payment.failed webhook.
    return current;
  }
  return TeamStatus.INCOMPLETE;
}

export function resolveTeamStatusAfterRefund(current: TeamStatus): TeamStatus {
  if (current === TeamStatus.PAID || current === TeamStatus.ON_HOLD) {
    return TeamStatus.REFUNDED;
  }
  return current;
}

export function resolveOrderStatusAfterFailure(current: OrderStatus): OrderStatus {
  if (current === OrderStatus.PAID || current === OrderStatus.MISMATCH) {
    return current;
  }
  return OrderStatus.FAILED;
}

/**
 * Strictly validates that the provider payment matches the server-created order.
 * Returns null if valid, or a descriptive mismatch reason otherwise.
 */
export function detectPaymentMismatch(params: {
  expectedOrderId: string;
  expectedAmountPaise: number;
  expectedCurrency: string;
  paymentOrderId: string;
  paymentAmountPaise: number;
  paymentCurrency: string;
}): string | null {
  if (params.paymentOrderId !== params.expectedOrderId) {
    return `ORDER_ID_MISMATCH: expected ${params.expectedOrderId}, got ${params.paymentOrderId}`;
  }
  if (params.paymentAmountPaise !== params.expectedAmountPaise) {
    return `AMOUNT_MISMATCH: expected ${params.expectedAmountPaise}, got ${params.paymentAmountPaise}`;
  }
  if (params.paymentCurrency.toUpperCase() !== params.expectedCurrency.toUpperCase()) {
    return `CURRENCY_MISMATCH: expected ${params.expectedCurrency}, got ${params.paymentCurrency}`;
  }
  return null;
}
