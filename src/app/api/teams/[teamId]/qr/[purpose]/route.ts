import { NextResponse } from "next/server";
import { QrPurpose } from "@prisma/client";
import QRCode from "qrcode";
import { z } from "zod";
import { handleApiError } from "@/lib/http";
import { AppError } from "@/lib/errors";
import { requireAuth } from "@/modules/auth/guards";
import { getTeamQrSvgData } from "@/modules/events/dashboard";

const uuidSchema = z.string().uuid();

export async function GET(
  request: Request,
  context: { params: Promise<{ teamId: string; purpose: string }> },
) {
  try {
    const session = await requireAuth(request);
    const { teamId, purpose } = await context.params;
    if (!uuidSchema.safeParse(teamId).success) {
      throw new AppError(400, "INVALID_TEAM_ID", "Invalid team ID.");
    }
    const normalizedPurpose =
      purpose.toUpperCase() === "FOOD_COUPON" || purpose.toLowerCase() === "food"
        ? QrPurpose.FOOD_COUPON
        : purpose.toUpperCase() === "REGISTRATION" || purpose.toLowerCase() === "registration"
          ? QrPurpose.REGISTRATION
          : null;

    if (!normalizedPurpose) {
      throw new AppError(400, "INVALID_QR_PURPOSE", "Unknown QR purpose.");
    }

    const token = await getTeamQrSvgData(teamId, normalizedPurpose, session);
    const dataUrl = await QRCode.toDataURL(token, {
      errorCorrectionLevel: "M",
      margin: 2,
      width: 280,
      color: { dark: "#000000", light: "#F2EDE1" },
    });

    return NextResponse.json(
      { purpose: normalizedPurpose, token, dataUrl },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    return handleApiError(err, request.headers.get("x-request-id") ?? undefined);
  }
}
