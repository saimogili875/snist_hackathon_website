import { NextResponse } from "next/server";
import { UserRole } from "@prisma/client";
import { db } from "@/lib/db";
import { handleApiError } from "@/lib/http";
import { requireCsrf, requireRole } from "@/modules/auth/guards";
import { buildRequestContext } from "@/modules/auth/request-context";
import { writeAuditLog } from "@/modules/admin/audit";
import { upsertTemplateSchema } from "@/modules/notifications/schemas";

export async function GET(request: Request) {
  try {
    await requireRole(request, [UserRole.SUPER_ADMIN]);
    const templates = await db.messageTemplate.findMany({ orderBy: { name: "asc" } });
    return NextResponse.json({ templates }, { status: 200, headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return handleApiError(err, request.headers.get("x-request-id") ?? undefined);
  }
}

export async function POST(request: Request) {
  try {
    requireCsrf(request);
    const session = await requireRole(request, [UserRole.SUPER_ADMIN]);
    const body = upsertTemplateSchema.parse(await request.json());
    const tpl = await db.messageTemplate.upsert({
      where: { name: body.name },
      update: {
        channel: body.channel,
        providerTemplateName: body.providerTemplateName ?? null,
        providerTemplateLang: body.providerTemplateLang,
        subject: body.subject ?? null,
        bodyTemplate: body.bodyTemplate,
        variablesJson: body.variablesJson,
        isActive: body.isActive,
      },
      create: {
        name: body.name,
        channel: body.channel,
        providerTemplateName: body.providerTemplateName ?? null,
        providerTemplateLang: body.providerTemplateLang,
        subject: body.subject ?? null,
        bodyTemplate: body.bodyTemplate,
        variablesJson: body.variablesJson,
        isActive: body.isActive,
      },
    });
    await writeAuditLog({
      session,
      action: "ADMIN_TEMPLATE_UPSERTED",
      targetType: "MessageTemplate",
      targetId: tpl.id,
      after: { name: tpl.name, channel: tpl.channel },
      ctx: buildRequestContext(request),
    });
    return NextResponse.json({ ok: true, template: tpl }, { status: 200 });
  } catch (err) {
    return handleApiError(err, request.headers.get("x-request-id") ?? undefined);
  }
}
