import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/http";
import { requireAuth } from "@/modules/auth/guards";
import { readAuthorizedSubmissionFile } from "@/modules/events/submissions";

export async function GET(
  request: Request,
  context: { params: Promise<{ fileKey: string }> },
) {
  try {
    const session = await requireAuth(request);
    const { fileKey } = await context.params;
    const url = new URL(request.url);
    const file = await readAuthorizedSubmissionFile({
      fileKey: decodeURIComponent(fileKey),
      exp: url.searchParams.get("exp"),
      sig: url.searchParams.get("sig"),
      session,
    });

    return new NextResponse(new Uint8Array(file.bytes), {
      status: 200,
      headers: {
        "Content-Type": file.mimeType,
        "Content-Disposition": `attachment; filename="${file.downloadName.replace(/"/g, "")}"`,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store",
      },
    });
  } catch (err) {
    return handleApiError(err, request.headers.get("x-request-id") ?? undefined);
  }
}
