import { NextResponse } from "next/server";
import { SubmissionType } from "@prisma/client";
import { z } from "zod";
import { handleApiError } from "@/lib/http";
import { AppError } from "@/lib/errors";
import { requireAuth, requireCsrf } from "@/modules/auth/guards";
import { buildRequestContext } from "@/modules/auth/request-context";
import { submissionTextOrUrlSchema } from "@/modules/events/schemas";
import { createSubmission, listSubmissionsForTeam } from "@/modules/events/submissions";
import { MAX_UPLOAD_BYTES } from "@/modules/events/upload-validation";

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
    const submissions = await listSubmissionsForTeam(teamId, session);
    return NextResponse.json({ submissions }, { status: 200, headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return handleApiError(err, request.headers.get("x-request-id") ?? undefined);
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ teamId: string }> },
) {
  try {
    requireCsrf(request);
    const session = await requireAuth(request);
    const { teamId } = await context.params;
    if (!uuidSchema.safeParse(teamId).success) {
      throw new AppError(400, "INVALID_TEAM_ID", "Invalid team ID.");
    }

    const contentType = request.headers.get("content-type") ?? "";
    const ctx = buildRequestContext(request);

    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      const rawType = String(formData.get("type") ?? "");
      const parsedType = z.nativeEnum(SubmissionType).parse(rawType);
      const title = formData.get("title") ? String(formData.get("title")).trim().slice(0, 160) : undefined;
      const description = formData.get("description")
        ? String(formData.get("description")).trim().slice(0, 4000)
        : undefined;
      const fileEntry = formData.get("file");

      if (!(fileEntry instanceof File)) {
        throw new AppError(400, "FILE_REQUIRED", "Please attach a PDF or PPTX file.");
      }
      if (fileEntry.size > MAX_UPLOAD_BYTES) {
        throw new AppError(413, "FILE_TOO_LARGE", "File exceeds the 10 MB upload limit.");
      }
      const bytes = Buffer.from(await fileEntry.arrayBuffer());

      const submission = await createSubmission({
        teamId,
        session,
        type: parsedType,
        title,
        description,
        file: {
          fileName: fileEntry.name,
          declaredMime: fileEntry.type,
          bytes,
        },
        ctx,
      });

      return NextResponse.json({ ok: true, submission }, { status: 201 });
    }

    const body = submissionTextOrUrlSchema.parse(await request.json());
    const submission = await createSubmission({
      teamId,
      session,
      type: body.type,
      title: body.title,
      description: body.description,
      url: body.url,
      ctx,
    });
    return NextResponse.json({ ok: true, submission }, { status: 201 });
  } catch (err) {
    return handleApiError(err, request.headers.get("x-request-id") ?? undefined);
  }
}
