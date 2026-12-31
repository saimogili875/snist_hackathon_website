import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/http";
import { AppError } from "@/lib/errors";
import { requireAuth } from "@/modules/auth/guards";
import { getStudentDashboardBySlug } from "@/modules/events/dashboard";

export async function GET(
  request: Request,
  context: { params: Promise<{ eventSlug: string }> },
) {
  try {
    const session = await requireAuth(request);
    const { eventSlug } = await context.params;
    if (eventSlug !== "hackathon" && eventSlug !== "ideathon" && eventSlug !== "podcast") {
      throw new AppError(404, "EVENT_NOT_FOUND", "Dashboard not found.");
    }
    const payload = await getStudentDashboardBySlug(eventSlug, session);
    if (!payload) {
      throw new AppError(404, "TEAM_NOT_FOUND", "No team registered for this event yet.");
    }
    return NextResponse.json(payload, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    return handleApiError(err, request.headers.get("x-request-id") ?? undefined);
  }
}
