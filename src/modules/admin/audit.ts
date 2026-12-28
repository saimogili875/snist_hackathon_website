import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import type { AuthSession } from "@/modules/auth/session";
import type { RequestContext } from "@/modules/auth/service";

export async function writeAuditLog(params: {
  session: AuthSession;
  action: string;
  targetType: string;
  targetId?: string | null;
  before?: unknown;
  after?: unknown;
  ctx?: RequestContext;
}): Promise<void> {
  await db.auditLog.create({
    data: {
      actorUserId: params.session.userId,
      actorRole: params.session.role,
      action: params.action,
      targetType: params.targetType,
      targetId: params.targetId ?? null,
      beforeJson:
        params.before !== undefined ? (params.before as Prisma.InputJsonValue) : undefined,
      afterJson:
        params.after !== undefined ? (params.after as Prisma.InputJsonValue) : undefined,
      ip: params.ctx?.ip ?? null,
      userAgent: params.ctx?.userAgent?.slice(0, 512) ?? null,
      requestId: params.ctx?.requestId ?? null,
    },
  });
}
