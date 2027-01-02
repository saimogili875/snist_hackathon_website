import { z } from "zod";
import {
  AnnouncementSeverity,
  PaymentSubmissionStatus,
  QrPurpose,
  SubmissionReviewStatus,
  TeamStatus,
} from "@prisma/client";

export const uuidParamSchema = z.string().uuid("Invalid identifier.");

export const adminTeamsQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  eventSlug: z.enum(["hackathon", "ideathon"]).optional(),
  status: z.nativeEnum(TeamStatus).optional(),
  sortBy: z.enum(["createdAt", "code", "name", "status"]).default("createdAt"),
  sortDir: z.enum(["asc", "desc"]).default("desc"),
  groupByStatus: z
    .enum(["true", "false"])
    .optional()
    .transform((v) => v === "true"),
  limit: z.coerce.number().int().min(1).max(200).default(100),
  offset: z.coerce.number().int().min(0).max(100_000).default(0),
});

export const adminPaymentsQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  eventSlug: z.enum(["hackathon", "ideathon", "podcast"]).optional(),
  status: z.nativeEnum(PaymentSubmissionStatus).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().min(0).max(100_000).default(0),
});

export const adminLiveRecordsQuerySchema = z.object({
  resource: z.enum(["submissions", "checkins", "coupons"]),
  eventSlug: z.enum(["hackathon", "ideathon"]).optional(),
  q: z.string().trim().max(120).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().min(0).max(100_000).default(0),
});

export const adminUpdateTeamSchema = z
  .object({
    name: z.string().trim().min(3).max(80).optional(),
    status: z.nativeEnum(TeamStatus).optional(),
    statusReason: z.string().trim().max(500).optional().nullable(),
  })
  .strict()
  .refine(
    (data) => {
      if (data.status === TeamStatus.ON_HOLD || data.status === TeamStatus.REJECTED) {
        return Boolean(data.statusReason && data.statusReason.trim().length > 0);
      }
      return true;
    },
    { message: "A reason is required when setting a team to ON_HOLD or REJECTED." },
  );

export const adminQrReissueSchema = z
  .object({
    purpose: z.nativeEnum(QrPurpose),
    reason: z.string().trim().min(2).max(200).default("Reissued by Super Admin"),
  })
  .strict();

export const adminProblemCreateSchema = z
  .object({
    eventSlug: z.enum(["hackathon", "ideathon"]),
    code: z.string().trim().min(2).max(32),
    track: z.string().trim().min(2).max(100),
    title: z.string().trim().min(2).max(160),
    description: z.string().trim().min(5).max(2000),
    teamLimit: z.number().int().positive().max(1000).nullable().optional(),
    isPublished: z.boolean().default(true),
    displayOrder: z.number().int().min(0).default(0),
  })
  .strict();

export const adminProblemUpdateSchema = adminProblemCreateSchema
  .omit({ eventSlug: true })
  .partial()
  .strict();

export const adminScheduleCreateSchema = z
  .object({
    eventSlug: z.enum(["podcast", "ideathon", "hackathon"]),
    title: z.string().trim().min(2).max(160),
    description: z.string().trim().max(1000).nullable().optional(),
    startsAt: z.string().datetime(),
    endsAt: z.string().datetime(),
    location: z.string().trim().max(160).nullable().optional(),
    category: z.string().trim().max(80).nullable().optional(),
    displayOrder: z.number().int().min(0).default(0),
    isPublished: z.boolean().default(true),
  })
  .strict();

export const adminCountdownCreateSchema = z
  .object({
    eventSlug: z.enum(["ideathon", "hackathon"]),
    title: z.string().trim().min(2).max(160),
    description: z.string().trim().max(1000).nullable().optional(),
    targetAt: z.string().datetime(),
    displayOrder: z.number().int().min(0).default(0),
    isPublished: z.boolean().default(true),
  })
  .strict();

export const adminAnnouncementCreateSchema = z
  .object({
    eventSlug: z.enum(["podcast", "ideathon", "hackathon"]).nullable().optional(),
    title: z.string().trim().min(2).max(160),
    body: z.string().trim().min(2).max(3000),
    severity: z.nativeEnum(AnnouncementSeverity).default(AnnouncementSeverity.INFO),
    isPinned: z.boolean().default(false),
    isPublished: z.boolean().default(true),
  })
  .strict();

export const adminMentorCreateSchema = z
  .object({
    name: z.string().trim().min(2).max(120),
    email: z.string().trim().email().nullable().optional(),
    organization: z.string().trim().max(160).nullable().optional(),
    expertise: z.string().trim().min(2).max(200),
    bio: z.string().trim().max(1000).nullable().optional(),
  })
  .strict();

export const adminMentorAssignSchema = z
  .object({
    mentorId: z.string().uuid(),
    teamId: z.string().uuid(),
    notes: z.string().trim().max(500).nullable().optional(),
  })
  .strict();

export const adminVenueCreateSchema = z
  .object({
    eventSlug: z.enum(["ideathon", "hackathon"]).nullable().optional(),
    name: z.string().trim().min(2).max(120),
    building: z.string().trim().min(1).max(120),
    floor: z.string().trim().max(40).nullable().optional(),
    hall: z.string().trim().min(1).max(80),
    capacity: z.number().int().positive().max(5000),
    notes: z.string().trim().max(500).nullable().optional(),
  })
  .strict();

export const adminVenueAssignSchema = z
  .object({
    venueId: z.string().uuid(),
    teamId: z.string().uuid(),
    seatLabel: z.string().trim().max(60).nullable().optional(),
  })
  .strict();

export const adminSubmissionReviewSchema = z
  .object({
    reviewStatus: z.nativeEnum(SubmissionReviewStatus),
    reviewerNotes: z.string().trim().max(2000).nullable().optional(),
  })
  .strict();

export const adminFeatureFlagUpdateSchema = z
  .object({
    key: z.string().trim().min(2).max(100),
    isEnabled: z.boolean(),
    comingSoonMessage: z.string().trim().max(400).nullable().optional(),
  })
  .strict();

export const adminEventUpdateSchema = z
  .object({
    eventId: z.string().uuid("Invalid event ID."),
    feePaise: z.number().int().min(0, "Fee cannot be negative.").max(10_000_000).optional(),
    whatsappCommunityUrl: z
      .string()
      .trim()
      .max(500)
      .nullable()
      .optional()
      .refine(
        (val) => {
          if (val === undefined || val === null || val === "") return true;
          try {
            const parsed = new URL(val);
            return parsed.protocol === "https:";
          } catch {
            return false;
          }
        },
        { message: "WhatsApp community link must be a valid https:// URL (or empty to clear)." },
      ),
  })
  .strict()
  .refine(
    (data) => data.feePaise !== undefined || data.whatsappCommunityUrl !== undefined,
    { message: "Provide a fee or WhatsApp community link to update." },
  );

export const adminSettingUpdateSchema = z
  .object({
    key: z.string().trim().min(2).max(100),
    valueJson: z.unknown(),
    description: z.string().trim().max(400).optional(),
  })
  .strict();

export const adminRuleUpdateSchema = z
  .object({
    id: z.string().uuid().optional(),
    slug: z.string().trim().min(2).max(80),
    title: z.string().trim().min(2).max(160),
    bodyMarkdown: z.string().trim().min(5).max(8000),
    isPublished: z.boolean().default(true),
    displayOrder: z.number().int().min(0).default(0),
  })
  .strict();

export const exportResourceSchema = z.enum([
  "teams",
  "payments",
  "submissions",
  "checkins",
  "coupons",
]);
export const exportFormatSchema = z.enum(["csv", "xlsx"]).default("csv");
