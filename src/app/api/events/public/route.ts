import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { handleApiError } from "@/lib/http";

export async function GET(request: Request) {
  try {
    // Strictly ordered: Podcast (1), Ideathon (2), Hackathon (3).
    // Never exposes whatsappCommunityUrl on public endpoints.
    const events = await db.event.findMany({
      orderBy: { displayOrder: "asc" },
      select: {
        id: true,
        type: true,
        name: true,
        slug: true,
        displayOrder: true,
        feePaise: true,
        currency: true,
        minTeamSize: true,
        maxTeamSize: true,
        registrationOpen: true,
        registrationDeadline: true,
        startsAt: true,
        endsAt: true,
      },
    });

    const [settings, rules, faqs] = await Promise.all([
      db.setting.findMany({
        where: { key: { in: ["help.phone", "help.email", "privacy.policy_version", "privacy.deletion_date"] } },
        select: { key: true, valueJson: true },
      }),
      db.rule.findMany({
        where: { isPublished: true },
        orderBy: { displayOrder: "asc" },
        select: { id: true, slug: true, title: true, bodyMarkdown: true, version: true },
      }),
      db.faq.findMany({
        where: { isPublished: true },
        orderBy: { displayOrder: "asc" },
        select: { id: true, question: true, answer: true },
      }),
    ]);

    return NextResponse.json({ events, settings, rules, faqs }, { status: 200 });
  } catch (err) {
    return handleApiError(err, request.headers.get("x-request-id") ?? undefined);
  }
}
