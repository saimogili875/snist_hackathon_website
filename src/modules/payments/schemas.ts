import { z } from "zod";

// .strict() rejects any client-supplied amount, currency, fee, or status.
export const createOrderRequestSchema = z
  .object({
    teamId: z.string().uuid("Invalid team ID."),
  })
  .strict();

// Browser callback ONLY hints that the user finished the modal; it NEVER marks PAID.
export const verifyHintRequestSchema = z
  .object({
    teamId: z.string().uuid("Invalid team ID."),
    razorpayOrderId: z.string().min(4).max(128).optional(),
  })
  .strict();

export const razorpayWebhookPayloadSchema = z.object({
  entity: z.string().optional(),
  event: z.string().min(1),
  created_at: z.number().optional(),
  payload: z.object({
    payment: z
      .object({
        entity: z.object({
          id: z.string().min(1),
          order_id: z.string().min(1),
          amount: z.number().int().positive(),
          currency: z.string().min(3).max(8),
          status: z.string().min(1),
          method: z.string().optional(),
          error_description: z.string().optional(),
        }),
      })
      .optional(),
    refund: z
      .object({
        entity: z.object({
          id: z.string().min(1),
          payment_id: z.string().min(1),
          amount: z.number().int().positive(),
          status: z.string().optional(),
        }),
      })
      .optional(),
  }),
});

export type RazorpayWebhookPayload = z.infer<typeof razorpayWebhookPayloadSchema>;
