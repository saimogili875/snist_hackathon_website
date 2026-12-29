import { NextResponse } from "next/server";
import { Prisma, UserRole } from "@prisma/client";
import { db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { handleApiError } from "@/lib/http";
import { requireCsrf, requireRole } from "@/modules/auth/guards";
import { buildRequestContext } from "@/modules/auth/request-context";
import {
  adminAnnouncementCreateSchema,
  adminCountdownCreateSchema,
  adminEventUpdateSchema,
  adminFeatureFlagUpdateSchema,
  adminMentorAssignSchema,
  adminMentorCreateSchema,
  adminProblemCreateSchema,
  adminRuleUpdateSchema,
  adminScheduleCreateSchema,
  adminSettingUpdateSchema,
  adminSubmissionReviewSchema,
  adminVenueAssignSchema,
  adminVenueCreateSchema,
  uuidParamSchema,
} from "@/modules/admin/schemas";
import { writeAuditLog } from "@/modules/admin/audit";
import {
  getAdminContentBundle,
  reviewSubmission,
  updateAdminEventConfig,
} from "@/modules/admin/service";

export async function GET(request: Request) {
  try {
    await requireRole(request, [UserRole.SUPER_ADMIN]);
    const bundle = await getAdminContentBundle();
    return NextResponse.json(bundle, { status: 200, headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return handleApiError(err, request.headers.get("x-request-id") ?? undefined);
  }
}

export async function POST(request: Request) {
  try {
    requireCsrf(request);
    const session = await requireRole(request, [UserRole.SUPER_ADMIN]);
    const ctx = buildRequestContext(request);
    const raw = (await request.json()) as { action?: string; payload?: unknown };

    switch (raw.action) {
      case "createProblem": {
        const data = adminProblemCreateSchema.parse(raw.payload);
        const event = await db.event.findUniqueOrThrow({ where: { slug: data.eventSlug } });
        const created = await db.problemStatement.create({
          data: {
            eventId: event.id,
            code: data.code,
            track: data.track,
            title: data.title,
            description: data.description,
            teamLimit: data.teamLimit ?? null,
            isPublished: data.isPublished,
            displayOrder: data.displayOrder,
          },
        });
        await writeAuditLog({ session, action: "ADMIN_PROBLEM_CREATED", targetType: "ProblemStatement", targetId: created.id, after: created, ctx });
        return NextResponse.json({ ok: true, item: created }, { status: 201 });
      }
      case "createSchedule": {
        const data = adminScheduleCreateSchema.parse(raw.payload);
        const event = await db.event.findUniqueOrThrow({ where: { slug: data.eventSlug } });
        const created = await db.scheduleItem.create({
          data: {
            eventId: event.id,
            title: data.title,
            description: data.description ?? null,
            startsAt: new Date(data.startsAt),
            endsAt: new Date(data.endsAt),
            location: data.location ?? null,
            category: data.category ?? null,
            displayOrder: data.displayOrder,
            isPublished: data.isPublished,
          },
        });
        await writeAuditLog({ session, action: "ADMIN_SCHEDULE_CREATED", targetType: "ScheduleItem", targetId: created.id, after: created, ctx });
        return NextResponse.json({ ok: true, item: created }, { status: 201 });
      }
      case "createCountdown": {
        const data = adminCountdownCreateSchema.parse(raw.payload);
        const event = await db.event.findUniqueOrThrow({ where: { slug: data.eventSlug } });
        const created = await db.countdownCheckpoint.create({
          data: {
            eventId: event.id,
            title: data.title,
            description: data.description ?? null,
            targetAt: new Date(data.targetAt),
            displayOrder: data.displayOrder,
            isPublished: data.isPublished,
          },
        });
        await writeAuditLog({ session, action: "ADMIN_COUNTDOWN_CREATED", targetType: "CountdownCheckpoint", targetId: created.id, after: created, ctx });
        return NextResponse.json({ ok: true, item: created }, { status: 201 });
      }
      case "createAnnouncement": {
        const data = adminAnnouncementCreateSchema.parse(raw.payload);
        const event = data.eventSlug
          ? await db.event.findUnique({ where: { slug: data.eventSlug } })
          : null;
        const created = await db.announcement.create({
          data: {
            eventId: event?.id ?? null,
            title: data.title,
            body: data.body,
            severity: data.severity,
            isPinned: data.isPinned,
            isPublished: data.isPublished,
            publishedAt: data.isPublished ? new Date() : null,
            createdById: session.userId,
          },
        });
        await writeAuditLog({ session, action: "ADMIN_ANNOUNCEMENT_CREATED", targetType: "Announcement", targetId: created.id, after: created, ctx });
        return NextResponse.json({ ok: true, item: created }, { status: 201 });
      }
      case "createMentor": {
        const data = adminMentorCreateSchema.parse(raw.payload);
        const created = await db.mentor.create({ data });
        await writeAuditLog({ session, action: "ADMIN_MENTOR_CREATED", targetType: "Mentor", targetId: created.id, after: created, ctx });
        return NextResponse.json({ ok: true, item: created }, { status: 201 });
      }
      case "assignMentor": {
        const data = adminMentorAssignSchema.parse(raw.payload);
        const created = await db.mentorAssignment.upsert({
          where: { teamId_mentorId: { teamId: data.teamId, mentorId: data.mentorId } },
          update: { notes: data.notes ?? null, assignedById: session.userId },
          create: {
            teamId: data.teamId,
            mentorId: data.mentorId,
            notes: data.notes ?? null,
            assignedById: session.userId,
          },
        });
        await writeAuditLog({ session, action: "ADMIN_MENTOR_ASSIGNED", targetType: "MentorAssignment", targetId: created.id, after: data, ctx });
        return NextResponse.json({ ok: true, item: created }, { status: 200 });
      }
      case "createVenue": {
        const data = adminVenueCreateSchema.parse(raw.payload);
        const event = data.eventSlug
          ? await db.event.findUnique({ where: { slug: data.eventSlug } })
          : null;
        const created = await db.venue.create({
          data: {
            eventId: event?.id ?? null,
            name: data.name,
            building: data.building,
            floor: data.floor ?? null,
            hall: data.hall,
            capacity: data.capacity,
            notes: data.notes ?? null,
          },
        });
        await writeAuditLog({ session, action: "ADMIN_VENUE_CREATED", targetType: "Venue", targetId: created.id, after: created, ctx });
        return NextResponse.json({ ok: true, item: created }, { status: 201 });
      }
      case "assignVenue": {
        const data = adminVenueAssignSchema.parse(raw.payload);
        const created = await db.venueAllotment.upsert({
          where: { teamId: data.teamId },
          update: { venueId: data.venueId, seatLabel: data.seatLabel ?? null, assignedById: session.userId },
          create: {
            teamId: data.teamId,
            venueId: data.venueId,
            seatLabel: data.seatLabel ?? null,
            assignedById: session.userId,
          },
        });
        await writeAuditLog({ session, action: "ADMIN_VENUE_ASSIGNED", targetType: "VenueAllotment", targetId: created.id, after: data, ctx });
        return NextResponse.json({ ok: true, item: created }, { status: 200 });
      }
      case "updateEventConfig": {
        const data = adminEventUpdateSchema.parse(raw.payload);
        const updated = await updateAdminEventConfig({
          eventId: data.eventId,
          feePaise: data.feePaise,
          whatsappCommunityUrl: data.whatsappCommunityUrl,
          session,
          ctx,
        });
        return NextResponse.json({ ok: true, item: updated }, { status: 200 });
      }
      case "toggleFeatureFlag": {
        const data = adminFeatureFlagUpdateSchema.parse(raw.payload);
        const existing = await db.featureFlag.findUnique({ where: { key: data.key } });
        if (!existing) throw new AppError(404, "FLAG_NOT_FOUND", "Feature flag not found.");
        const updated = await db.featureFlag.update({
          where: { key: data.key },
          data: {
            isEnabled: data.isEnabled,
            ...(data.comingSoonMessage !== undefined ? { comingSoonMessage: data.comingSoonMessage } : {}),
          },
        });
        await writeAuditLog({ session, action: "ADMIN_FLAG_UPDATED", targetType: "FeatureFlag", targetId: updated.key, before: { isEnabled: existing.isEnabled }, after: { isEnabled: updated.isEnabled }, ctx });
        return NextResponse.json({ ok: true, item: updated }, { status: 200 });
      }
      case "updateSetting": {
        const data = adminSettingUpdateSchema.parse(raw.payload);
        const existing = await db.setting.findUnique({ where: { key: data.key } });
        const updated = await db.setting.upsert({
          where: { key: data.key },
          update: {
            valueJson: data.valueJson as Prisma.InputJsonValue,
            ...(data.description ? { description: data.description } : {}),
          },
          create: {
            key: data.key,
            valueJson: data.valueJson as Prisma.InputJsonValue,
            description: data.description ?? null,
          },
        });
        await writeAuditLog({ session, action: "ADMIN_SETTING_UPDATED", targetType: "Setting", targetId: updated.key, before: existing?.valueJson, after: data.valueJson, ctx });
        return NextResponse.json({ ok: true, item: updated }, { status: 200 });
      }
      case "upsertRule": {
        const data = adminRuleUpdateSchema.parse(raw.payload);
        const updated = await db.rule.upsert({
          where: { slug: data.slug },
          update: {
            title: data.title,
            bodyMarkdown: data.bodyMarkdown,
            isPublished: data.isPublished,
            displayOrder: data.displayOrder,
            version: { increment: 1 },
          },
          create: {
            slug: data.slug,
            title: data.title,
            bodyMarkdown: data.bodyMarkdown,
            isPublished: data.isPublished,
            displayOrder: data.displayOrder,
          },
        });
        await writeAuditLog({ session, action: "ADMIN_RULE_UPSERTED", targetType: "Rule", targetId: updated.id, after: { slug: updated.slug, title: updated.title }, ctx });
        return NextResponse.json({ ok: true, item: updated }, { status: 200 });
      }
      case "reviewSubmission": {
        const payloadObj = (raw.payload ?? {}) as Record<string, unknown>;
        const submissionId = uuidParamSchema.parse(payloadObj.submissionId);
        const data = adminSubmissionReviewSchema.parse({
          reviewStatus: payloadObj.reviewStatus,
          reviewerNotes: payloadObj.reviewerNotes,
        });
        const updated = await reviewSubmission({ submissionId, ...data, session, ctx });
        return NextResponse.json({ ok: true, item: updated }, { status: 200 });
      }
      default:
        throw new AppError(400, "UNKNOWN_ACTION", "Unknown admin action.");
    }
  } catch (err) {
    return handleApiError(err, request.headers.get("x-request-id") ?? undefined);
  }
}
