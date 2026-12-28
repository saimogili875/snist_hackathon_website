import { NextResponse } from "next/server";
import { UserRole } from "@prisma/client";
import { handleApiError } from "@/lib/http";
import { requireRole } from "@/modules/auth/guards";
import { buildRequestContext } from "@/modules/auth/request-context";
import { exportFormatSchema, exportResourceSchema } from "@/modules/admin/schemas";
import {
  buildExportTable,
  serializeExportCsv,
  serializeExportXlsx,
} from "@/modules/admin/exports";
import { writeAuditLog } from "@/modules/admin/audit";

export async function GET(
  request: Request,
  context: { params: Promise<{ resource: string }> },
) {
  try {
    const session = await requireRole(request, [UserRole.SUPER_ADMIN]);
    const { resource } = await context.params;
    const validResource = exportResourceSchema.parse(resource);
    const url = new URL(request.url);
    const format = exportFormatSchema.parse(url.searchParams.get("format") ?? "csv");

    const table = await buildExportTable(validResource);

    await writeAuditLog({
      session,
      action: "ADMIN_EXPORT_DOWNLOADED",
      targetType: "Export",
      targetId: validResource,
      after: { format, rowCount: table.rows.length },
      ctx: buildRequestContext(request),
    });

    if (format === "xlsx") {
      const buffer = await serializeExportXlsx(table);
      return new NextResponse(new Uint8Array(buffer), {
        status: 200,
        headers: {
          "Content-Type":
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "Content-Disposition": `attachment; filename="${table.fileBaseName}.xlsx"`,
          "X-Content-Type-Options": "nosniff",
          "Cache-Control": "no-store",
        },
      });
    }

    const csv = serializeExportCsv(table);
    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${table.fileBaseName}.csv"`,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    return handleApiError(err, request.headers.get("x-request-id") ?? undefined);
  }
}
