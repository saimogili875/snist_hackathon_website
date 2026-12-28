import { db } from "@/lib/db";
import { AppError } from "@/lib/errors";

export interface RateLimitRule {
  scope: string;
  key: string;
  maxRequests: number;
  windowSeconds: number;
}

export interface RateLimitResult {
  allowed: boolean;
  count: number;
  remaining: number;
  resetAt: Date;
}

/**
 * Atomic PostgreSQL-backed fixed-window rate limiter.
 * Safe across multiple web replicas and worker processes without Redis.
 */
export async function checkRateLimit(rule: RateLimitRule): Promise<RateLimitResult> {
  const now = new Date();
  const windowMs = rule.windowSeconds * 1000;
  const windowStartMs = Math.floor(now.getTime() / windowMs) * windowMs;
  const windowStart = new Date(windowStartMs);
  const expiresAt = new Date(windowStartMs + windowMs);
  const bucketKey = `${rule.scope}:${rule.key}:${windowStartMs}`;

  const rows = await db.$queryRaw<Array<{ count: number; expires_at: Date }>>`
    INSERT INTO rate_limit_buckets ("key", "count", "window_start", "expires_at")
    VALUES (${bucketKey}, 1, ${windowStart}, ${expiresAt})
    ON CONFLICT ("key")
    DO UPDATE SET "count" = rate_limit_buckets."count" + 1
    RETURNING "count", "expires_at"
  `;

  const row = rows[0];
  const count = row ? Number(row.count) : 1;
  const resetAt = row?.expires_at ? new Date(row.expires_at) : expiresAt;
  const remaining = Math.max(0, rule.maxRequests - count);

  return {
    allowed: count <= rule.maxRequests,
    count,
    remaining,
    resetAt,
  };
}

export async function enforceRateLimit(rule: RateLimitRule): Promise<void> {
  const result = await checkRateLimit(rule);
  if (!result.allowed) {
    throw new AppError(
      429,
      "RATE_LIMITED",
      "Too many requests. Please wait a moment and try again.",
      `Rate limit exceeded for scope=${rule.scope}`,
    );
  }
}

export async function pruneExpiredRateLimits(): Promise<number> {
  const deleted = await db.rateLimitBucket.deleteMany({
    where: { expiresAt: { lt: new Date() } },
  });
  return deleted.count;
}
