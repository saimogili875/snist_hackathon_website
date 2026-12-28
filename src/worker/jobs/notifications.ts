import { logger } from "@/lib/logger";
import {
  enqueuePaymentReminderTick,
  processDueDeliveries,
} from "@/modules/notifications/service";

export const REMINDER_TICK_QUEUE = "notifications.reminder-tick";
export const DISPATCH_DELIVERIES_QUEUE = "notifications.dispatch-due";

export async function runReminderTickJob(): Promise<void> {
  const result = await enqueuePaymentReminderTick(new Date());
  logger.info("Payment reminder tick complete", result);
}

export async function runDispatchDueDeliveriesJob(): Promise<void> {
  const result = await processDueDeliveries(50, new Date());
  logger.info("Processed due notification deliveries", result);
}
