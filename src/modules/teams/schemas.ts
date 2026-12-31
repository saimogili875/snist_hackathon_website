import { z } from "zod";
import { emailSchema, passwordSchema } from "@/modules/auth/schemas";

/**
 * Normalize Indian 10-digit mobile numbers or E.164 strings into strict E.164.
 */
export function normalizePhoneToE164(raw: string): string {
  const cleaned = raw.replace(/[\s\-()]/g, "");
  if (/^\+[1-9]\d{7,14}$/.test(cleaned)) {
    return cleaned;
  }
  if (/^[6-9]\d{9}$/.test(cleaned)) {
    return `+91${cleaned}`;
  }
  if (/^91[6-9]\d{9}$/.test(cleaned)) {
    return `+${cleaned}`;
  }
  return cleaned;
}

export const phoneE164Schema = z
  .string()
  .trim()
  .transform(normalizePhoneToE164)
  .refine((val) => /^\+[1-9]\d{7,14}$/.test(val), {
    message: "Enter a valid phone number (e.g., 9441714975 or +919441714975).",
  });

export const memberInputSchema = z.object({
  name: z.string().trim().min(2, "Member name is required.").max(120),
  email: emailSchema,
  phone: phoneE164Schema,
  college: z.string().trim().min(2, "College name is required.").max(160),
  academicYear: z.string().trim().min(1, "Academic year is required.").max(32),
  rollNumber: z.string().trim().min(2, "Roll number is required.").max(48),
  isLead: z.boolean(),
});

// .strict() rejects unexpected client-supplied fields like status, role, feePaise, or leaderUserId.
export const registerTeamSchema = z
  .object({
    eventSlug: z.enum(["podcast", "hackathon", "ideathon"]),
    teamName: z
      .string()
      .trim()
      .max(80, "Team name must be at most 80 characters.")
      .optional()
      .default(""),
    password: passwordSchema.optional(),
    verificationToken: z.string().min(20).max(512),
    members: z.array(memberInputSchema).min(1).max(10),
    privacyConsent: z.literal(true, {
      errorMap: () => ({ message: "You must accept the privacy notice to register." }),
    }),
    whatsappOptIn: z.boolean().default(false),
    emailUpdatesOptIn: z.boolean().default(true),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.eventSlug !== "podcast" && data.teamName.trim().length < 3) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["teamName"],
        message: "Team name must be at least 3 characters.",
      });
    }
  });

export type RegisterTeamInput = z.infer<typeof registerTeamSchema>;
