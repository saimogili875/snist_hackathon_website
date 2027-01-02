import { NextResponse } from "next/server";
import { z } from "zod";
import { AppError } from "@/lib/errors";
import { handleApiError } from "@/lib/http";
import { requireAuth } from "@/modules/auth/guards";
import { getPaymentScreenshot } from "@/modules/payments/service";

const uuidSchema = z.string().uuid();

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const session = await requireAuth(request);
    const { id } = await context.params;
    if (!uuidSchema.safeParse(id).success) {
      throw new AppError(400, "INVALID_SUBMISSION_ID", "Invalid payment submission ID.");
    }

    const file = await getPaymentScreenshot({ submissionId: id, session });
    return new NextResponse(new Uint8Array(file.data), {
      status: 200,
      headers: {
        "Content-Type": file.mimeType,
        "Content-Length": String(file.sizeBytes),
        "Content-Disposition": "inline",
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    return handleApiError(err, request.headers.get("x-request-id") ?? undefined);
  }
}
