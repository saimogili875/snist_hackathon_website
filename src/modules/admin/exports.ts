import ExcelJS from "exceljs";
import { buildSafeCsv, neutralizeSpreadsheetCell } from "@/lib/csv";
import { db } from "@/lib/db";
import { formatIst } from "@/lib/time";

export interface ExportTableData {
  fileBaseName: string;
  headers: string[];
  rows: Array<Array<string | number | null>>;
}

export async function buildExportTable(
  resource: "teams" | "payments" | "submissions" | "checkins" | "coupons",
): Promise<ExportTableData> {
  if (resource === "teams") {
    const teams = await db.team.findMany({
      include: {
        event: { select: { name: true } },
        members: { where: { isLead: true }, select: { name: true, email: true, phoneE164: true, college: true } },
        problemStatement: { select: { code: true, track: true } },
      },
      orderBy: [{ eventId: "asc" }, { createdAt: "desc" }],
    });

    return {
      fileBaseName: "navasrushti27-teams",
      headers: [
        "Team ID",
        "Event",
        "Team Name",
        "Team-Lead Name",
        "Status",
        "Team-Lead Mobile",
        "Team-Lead Email",
        "College",
        "Track",
        "Created (IST)",
      ],
      rows: teams.map((t) => {
        const lead = t.members[0];
        return [
          t.code,
          t.event.name,
          t.name,
          lead?.name ?? "",
          t.status,
          lead?.phoneE164 ?? "",
          lead?.email ?? "",
          lead?.college ?? "",
          t.problemStatement ? `${t.problemStatement.code} ${t.problemStatement.track}` : "",
          formatIst(t.createdAt),
        ];
      }),
    };
  }

  if (resource === "payments") {
    const submissions = await db.paymentSubmission.findMany({
      include: {
        team: {
          select: {
            code: true,
            name: true,
            event: { select: { name: true, currency: true } },
          },
        },
        reviewedBy: { select: { email: true } },
      },
      orderBy: { createdAt: "desc" },
    });

    return {
      fileBaseName: "navasrushti27-payments",
      headers: [
        "Date (IST)",
        "Team ID",
        "Team Name",
        "Event",
        "Amount (INR)",
        "Currency",
        "Status",
        "UTR",
        "Reviewed By",
        "Reject Reason",
      ],
      rows: submissions.map((p) => [
        formatIst(p.reviewedAt ?? p.createdAt),
        p.team.code,
        p.team.name,
        p.team.event.name,
        (p.amountPaise / 100).toFixed(2),
        p.team.event.currency,
        p.status,
        p.utr ?? "",
        p.reviewedBy?.email ?? "",
        p.rejectReason ?? "",
      ]),
    };
  }

  if (resource === "submissions") {
    const subs = await db.submission.findMany({
      include: {
        team: { select: { code: true, name: true } },
        event: { select: { name: true } },
      },
      orderBy: { createdAt: "desc" },
    });

    return {
      fileBaseName: "navasrushti27-submissions",
      headers: [
        "Team ID",
        "Team Name",
        "Event",
        "Type",
        "Version",
        "Title",
        "URL",
        "File Name",
        "Review Status",
        "Reviewer Notes",
        "Submitted (IST)",
      ],
      rows: subs.map((s) => [
        s.team.code,
        s.team.name,
        s.event.name,
        s.type,
        String(s.version),
        s.title ?? "",
        s.url ?? "",
        s.fileNameOriginal ?? "",
        s.reviewStatus,
        s.reviewerNotes ?? "",
        formatIst(s.createdAt),
      ]),
    };
  }

  if (resource === "checkins") {
    const rows = await db.checkIn.findMany({
      include: {
        team: { select: { code: true, name: true } },
        member: { select: { name: true, rollNumber: true, college: true } },
      },
      orderBy: { checkedInAt: "desc" },
    });

    return {
      fileBaseName: "navasrushti27-checkins",
      headers: ["Checked In (IST)", "Team ID", "Team Name", "Member Name", "Roll Number", "College", "Checkpoint"],
      rows: rows.map((r) => [
        formatIst(r.checkedInAt),
        r.team.code,
        r.team.name,
        r.member.name,
        r.member.rollNumber,
        r.member.college,
        r.checkpoint,
      ]),
    };
  }

  const coupons = await db.couponRedemption.findMany({
    include: {
      meal: { select: { code: true, name: true } },
      team: { select: { code: true, name: true } },
      member: { select: { name: true, rollNumber: true } },
    },
    orderBy: { redeemedAt: "desc" },
  });

  return {
    fileBaseName: "navasrushti27-coupons",
    headers: ["Redeemed (IST)", "Meal", "Team ID", "Team Name", "Member Name", "Roll Number"],
    rows: coupons.map((c) => [
      formatIst(c.redeemedAt),
      `${c.meal.code} — ${c.meal.name}`,
      c.team.code,
      c.team.name,
      c.member.name,
      c.member.rollNumber,
    ]),
  };
}

export function serializeExportCsv(data: ExportTableData): string {
  return buildSafeCsv(data.headers, data.rows);
}

/**
 * Generates an XLSX workbook where EVERY string cell is neutralized against
 * Excel formula injection and explicitly stored as a text string value.
 */
export async function serializeExportXlsx(data: ExportTableData): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "NavaSrushti'27 Admin";
  const sheet = workbook.addWorksheet("Export");

  const headerRow = sheet.addRow(data.headers.map((h) => neutralizeSpreadsheetCell(h)));
  headerRow.font = { bold: true };

  for (const row of data.rows) {
    const safeRow = sheet.addRow(row.map((cell) => neutralizeSpreadsheetCell(cell)));
    safeRow.eachCell((cell) => {
      // Force string cell representation so Excel never evaluates leading formula tokens.
      cell.value = String(cell.value ?? "");
      cell.numFmt = "@";
    });
  }

  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer);
}
