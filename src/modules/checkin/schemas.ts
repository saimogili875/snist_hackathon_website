import { z } from "zod";

export const qrTokenInputSchema = z
  .object({
    token: z.string().trim().min(10, "Invalid QR token.").max(256),
  })
  .strict();

export const commitCheckInSchema = z
  .object({
    token: z.string().trim().min(10).max(256),
    memberIds: z.array(z.string().uuid()).min(1, "Select at least one member.").max(10),
    checkpoint: z
      .string()
      .trim()
      .regex(/^[A-Z0-9_]{2,48}$/)
      .default("REGISTRATION_DESK"),
  })
  .strict();

export const redeemCouponSchema = z
  .object({
    token: z.string().trim().min(10).max(256),
    memberId: z.string().uuid("Invalid member ID."),
    mealId: z.string().uuid("Invalid meal ID."),
  })
  .strict();
