import { NextResponse } from "next/server";
import { z } from "zod";
import { AppError } from "@/lib/errors";
import { getClientIp, getClientIpHash, handleApiError } from "@/lib/http";
import { requireAuth, requireCsrf } from "@/modules/auth/guards";
import { getTeamUpiPaymentInfo, submitUpiPayment } from "@/modules/payments/service";

const uuidSchema = z.string().uuid();

export async function GET(
  request: Request,
  context: { params: Promise<{ teamId: string }> },
) {
  try {
    const session = await requireAuth(request);
    const { teamId } = await context.params;
    if (!uuidSchema.safeParse(teamId).success) {
      throw new AppError(400, "INVALID_TEAM_ID", "Invalid team ID.");
    }
    const payment = await getTeamUpiPaymentInfo(teamId, session);
    return NextResponse.json({ payment }, { status: 200, headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return handleApiError(err, request.headers.get("x-request-id") ?? undefined);
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ teamId: string }> },
) {
  try {
    const session = await requireAuth(request);
    requireCsrf(request);
    const { teamId } = await context.params;
    if (!uuidSchema.safeParse(teamId).success) {
      throw new AppError(400, "INVALID_TEAM_ID", "Invalid team ID.");
    }

    const contentType = request.headers.get("content-type") ?? "";
    if (!contentType.includes("multipart/form-data")) {
      throw new AppError(
        400,
        "INVALID_CONTENT_TYPE",
        "Submit payment as multipart/form-data with utr and screenshot.",
      );
    }

    const formData = await request.formData();
    const allowedKeys = new Set(["utr", "screenshot"]);
    for (const key of formData.keys()) {
      if (!allowedKeys.has(key)) {
        throw new AppError(400, "UNEXPECTED_FIELD", `Unexpected field: ${key}`);
      }
    }

    const utrRaw = formData.get("utr");
    const file = formData.get("screenshot");
    if (utrRaw !== null && typeof utrRaw !== "string") {
      throw new AppError(400, "INVALID_UTR", "Invalid UTR value.");
    }
    if (!(file instanceof File)) {
      throw new AppError(400, "SCREENSHOT_REQUIRED", "Payment screenshot file is required.");
    }

    const screenshotBuffer = Buffer.from(await file.arrayBuffer());
    const result = await submitUpiPayment({
      teamId,
      utr: typeof utrRaw === "string" ? utrRaw : undefined,
      screenshotBuffer,
      session,
      ctx: {
        ip: getClientIp(request),
        ipHash: getClientIpHash(request),
        requestId: request.headers.get("x-request-id") ?? undefined,
      },
    });

    return NextResponse.json(
      { submission: result },
      { status: 201, headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    return handleApiError(err, request.headers.get("x-request-id") ?? undefined);
  }
}
