import { afterAll, beforeAll, describe, expect, it } from "vitest";
import crypto from "node:crypto";
import { EventType, PrismaClient, UserRole } from "@prisma/client";
import { updateAdminEventConfig } from "@/modules/admin/service";
import type { AuthSession } from "@/modules/auth/session";

const dbUrl = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL;
const hasDb = Boolean(dbUrl);

describe.skipIf(!hasDb)("Admin event fee & WhatsApp link updates with audit log (PostgreSQL)", () => {
  const prisma = new PrismaClient({
    datasources: dbUrl ? { db: { url: dbUrl } } : undefined,
  });

  const suffix = crypto.randomBytes(4).toString("hex");
  let eventId = "";
  let originalFeePaise = 0;
  let originalWhatsappUrl: string | null = null;
  let adminSession: AuthSession;
  const ctx = { ip: "127.0.0.1", ipHash: `adm-ip-${suffix}`, requestId: `req-${suffix}` };

  beforeAll(async () => {
    const ev = await prisma.event.findUniqueOrThrow({ where: { type: EventType.IDEATHON } });
    eventId = ev.id;
    originalFeePaise = ev.feePaise;
    originalWhatsappUrl = ev.whatsappCommunityUrl;

    const admin = await prisma.user.create({
      data: { email: `adm-ev-${suffix}@test.local`, role: UserRole.SUPER_ADMIN },
    });
    adminSession = {
      sessionId: crypto.randomUUID(),
      userId: admin.id,
      email: admin.email,
      role: UserRole.SUPER_ADMIN,
      csrfSecret: "csrf",
      expiresAt: new Date(Date.now() + 3600_000),
    };
  });

  afterAll(async () => {
    await prisma.event.update({
      where: { id: eventId },
      data: {
        feePaise: originalFeePaise,
        whatsappCommunityUrl: originalWhatsappUrl,
      },
    });
    await prisma.$disconnect();
  });

  it("updates fee and WhatsApp URL and writes ADMIN_EVENT_UPDATED audit log with before/after", async () => {
    const newUrl = `https://chat.whatsapp.com/AdminUpdated-${suffix}`;
    const updated = await updateAdminEventConfig({
      eventId,
      feePaise: 75000,
      whatsappCommunityUrl: newUrl,
      session: adminSession,
      ctx,
    });

    expect(updated.feePaise).toBe(75000);
    expect(updated.whatsappCommunityUrl).toBe(newUrl);

    const log = await prisma.auditLog.findFirst({
      where: {
        action: "ADMIN_EVENT_UPDATED",
        targetType: "Event",
        targetId: eventId,
        requestId: ctx.requestId,
      },
      orderBy: { createdAt: "desc" },
    });

    expect(log).not.toBeNull();
    expect(log!.actorUserId).toBe(adminSession.userId);
    expect(log!.beforeJson).toMatchObject({
      feePaise: originalFeePaise,
      whatsappCommunityUrl: originalWhatsappUrl,
    });
    expect(log!.afterJson).toMatchObject({
      feePaise: 75000,
      whatsappCommunityUrl: newUrl,
    });
  });
});
