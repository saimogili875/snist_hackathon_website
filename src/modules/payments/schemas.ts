import { z } from "zod";

// .strict() rejects any client-supplied amount, currency, fee, or status.
export const submitUpiPaymentSchema = z
  .object({
    utr: z
      .string()
      .trim()
      .optional()
      .transform((v) => (v && v.length > 0 ? v : undefined))
      .refine((v) => v === undefined || /^[0-9]{12}$/.test(v), {
        message: "UTR must be a 12-digit numeric reference number.",
      }),
  })
  .strict();

export const adminReviewPaymentSchema = z
  .object({
    action: z.enum(["APPROVE", "REJECT"]),
    reason: z.string().trim().max(500).optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.action === "REJECT" && (!data.reason || data.reason.trim().length < 3)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["reason"],
        message: "A rejection reason (at least 3 characters) is required.",
      });
    }
  });

export type SubmitUpiPaymentInput = z.infer<typeof submitUpiPaymentSchema>;
export type AdminReviewPaymentInput = z.infer<typeof adminReviewPaymentSchema>;
