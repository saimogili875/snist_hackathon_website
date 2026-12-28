import { z } from "zod";
import { CampaignChannel, NotificationChannel, TeamStatus } from "@prisma/client";

export const campaignFilterSchema = z
  .object({
    eventSlug: z.enum(["hackathon", "ideathon"]).optional(),
    statuses: z.array(z.nativeEnum(TeamStatus)).optional(),
    track: z.string().trim().max(120).optional(),
    college: z.string().trim().max(160).optional(),
    teamIds: z.array(z.string().uuid()).max(200).optional(),
  })
  .strict();

export const previewCampaignSchema = z
  .object({
    templateId: z.string().uuid(),
    channel: z.nativeEnum(CampaignChannel),
    filter: campaignFilterSchema,
  })
  .strict();

export const createConfirmedCampaignSchema = z
  .object({
    name: z.string().trim().min(2).max(120),
    templateId: z.string().uuid(),
    channel: z.nativeEnum(CampaignChannel),
    filter: campaignFilterSchema,
    confirmed: z.literal(true, {
      errorMap: () => ({ message: "Explicit confirmation is required before sending a campaign." }),
    }),
  })
  .strict();

export const instantPaymentLinkSchema = z
  .object({
    teamId: z.string().uuid().optional(),
    allPending: z.boolean().optional(),
    channel: z.nativeEnum(CampaignChannel).default(CampaignChannel.BOTH),
  })
  .strict()
  .refine((v) => Boolean(v.teamId || v.allPending), {
    message: "Specify a teamId or set allPending=true.",
  });

export const upsertTemplateSchema = z
  .object({
    name: z.string().trim().min(2).max(80),
    channel: z.nativeEnum(NotificationChannel),
    providerTemplateName: z.string().trim().max(120).nullable().optional(),
    providerTemplateLang: z.string().trim().min(2).max(16).default("en"),
    subject: z.string().trim().max(200).nullable().optional(),
    bodyTemplate: z.string().trim().min(5).max(4000),
    variablesJson: z.array(z.string().trim().min(1).max(60)).default([]),
    isActive: z.boolean().default(true),
  })
  .strict();

export type CampaignFilter = z.infer<typeof campaignFilterSchema>;
