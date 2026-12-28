import { logger } from "@/lib/logger";
import { reconcilePendingOrders } from "@/modules/payments/reconcile";

export const RECONCILE_PAYMENTS_QUEUE = "payments.reconcile-pending";

export async function runReconcilePaymentsJob(): Promise<void> {
  const result = await reconcilePendingOrders(50);
  logger.info("Reconciled pending payment orders", result);
}
