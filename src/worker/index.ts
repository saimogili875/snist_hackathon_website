import "dotenv/config";
import PgBoss from "pg-boss";
import { getEnv } from "@/lib/env";
import { logger } from "@/lib/logger";
import { pruneExpiredRateLimits } from "@/lib/rate-limit";
import {
  DISPATCH_DELIVERIES_QUEUE,
  REMINDER_TICK_QUEUE,
  runDispatchDueDeliveriesJob,
  runReminderTickJob,
} from "@/worker/jobs/notifications";

async function startWorker() {
  const env = getEnv();
  const boss = new PgBoss({
    connectionString: env.DATABASE_URL,
    schema: env.PG_BOSS_SCHEMA,
  });

  boss.on("error", (err) => {
    logger.error("pg-boss worker error", { err });
  });

  await boss.start();
  await boss.createQueue("maintenance.prune-rate-limits");
  await boss.createQueue(REMINDER_TICK_QUEUE);
  await boss.createQueue(DISPATCH_DELIVERIES_QUEUE);

  // Unschedule legacy payment reconciliation job if present in pg-boss.
  await boss.unschedule("payments.reconcile").catch(() => undefined);
  await boss.unschedule("reconcile-payments").catch(() => undefined);

  await boss.schedule("maintenance.prune-rate-limits", "*/15 * * * *");
  await boss.work("maintenance.prune-rate-limits", async () => {
    const pruned = await pruneExpiredRateLimits();
    logger.info("Pruned expired rate limit buckets", { pruned });
  });

  await boss.schedule(REMINDER_TICK_QUEUE, "*/15 * * * *");
  await boss.work(REMINDER_TICK_QUEUE, async () => {
    await runReminderTickJob();
  });

  await boss.schedule(DISPATCH_DELIVERIES_QUEUE, "*/2 * * * *");
  await boss.work(DISPATCH_DELIVERIES_QUEUE, async () => {
    await runDispatchDueDeliveriesJob();
  });

  logger.info("NavaSrushti'27 worker started", {
    schema: env.PG_BOSS_SCHEMA,
    concurrency: env.WORKER_CONCURRENCY,
  });

  const shutdown = async (signal: string) => {
    logger.info("Shutting down worker", { signal });
    await boss.stop({ graceful: true, timeout: 10000 });
    process.exit(0);
  };

  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
}

startWorker().catch((err) => {
  logger.error("Worker failed to start", {
    err: err instanceof Error ? err : new Error("Unknown error"),
  });
  process.exit(1);
});
