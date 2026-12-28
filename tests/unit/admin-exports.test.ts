import { describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import { TeamStatus } from "@prisma/client";
import { adminUpdateTeamSchema } from "@/modules/admin/schemas";
import { serializeExportCsv, serializeExportXlsx } from "@/modules/admin/exports";

describe("admin exports (CSV & XLSX formula injection)", () => {
  const sample = {
    fileBaseName: "test",
    headers: ["Team ID", "Team Name", "Lead"],
    rows: [
      ["NS27-HK-0001", "=CMD|'/C calc'!A0", "+SUM(1,2)"],
      ["NS27-HK-0002", "-1+1", "@HYPERLINK(\"http://evil\")"],
    ],
  };

  it("escapes dangerous formula prefixes in CSV output", () => {
    const csv = serializeExportCsv(sample);
    expect(csv).toContain("'=CMD|'/C calc'!A0");
    expect(csv).toContain("'+SUM(1,2)");
    expect(csv).toContain("'-1+1");
    expect(csv).toContain("'@HYPERLINK");
  });

  it("neutralizes dangerous formula prefixes and forces text format in XLSX output", async () => {
    const buffer = await serializeExportXlsx(sample);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength) as ArrayBuffer);
    const sheet = wb.getWorksheet("Export")!;
    expect(sheet.getRow(2).getCell(2).value).toBe("'=CMD|'/C calc'!A0");
    expect(sheet.getRow(2).getCell(2).numFmt).toBe("@");
    expect(sheet.getRow(2).getCell(3).value).toBe("'+SUM(1,2)");
    expect(sheet.getRow(3).getCell(2).value).toBe("'-1+1");
    expect(sheet.getRow(3).getCell(3).value).toBe("'@HYPERLINK(\"http://evil\")");
  });

  it("requires a reason when setting a team to ON_HOLD or REJECTED", () => {
    expect(adminUpdateTeamSchema.safeParse({ status: TeamStatus.ON_HOLD }).success).toBe(false);
    expect(adminUpdateTeamSchema.safeParse({ status: TeamStatus.REJECTED, statusReason: "  " }).success).toBe(false);
    expect(adminUpdateTeamSchema.safeParse({ status: TeamStatus.ON_HOLD, statusReason: "Verify ID" }).success).toBe(true);
    expect(adminUpdateTeamSchema.safeParse({ status: TeamStatus.PAID }).success).toBe(true);
  });
});
