import type { Prisma } from "@prisma/client";

/**
 * Atomically allocates the next readable team code for an event (e.g. NS27-HK-0001).
 * Uses PostgreSQL INSERT ... ON CONFLICT DO UPDATE row locking inside the caller's transaction.
 */
export async function allocateTeamCode(
  tx: Prisma.TransactionClient,
  eventId: string,
  codePrefix: string,
): Promise<string> {
  const rows = await tx.$queryRaw<Array<{ last_value: number }>>`
    INSERT INTO event_code_counters ("event_id", "last_value", "updated_at")
    VALUES (${eventId}::uuid, 1, NOW())
    ON CONFLICT ("event_id")
    DO UPDATE SET "last_value" = event_code_counters."last_value" + 1, "updated_at" = NOW()
    RETURNING "last_value"
  `;

  const seq = Number(rows[0]?.last_value ?? 1);
  return `${codePrefix}-${String(seq).padStart(4, "0")}`;
}
