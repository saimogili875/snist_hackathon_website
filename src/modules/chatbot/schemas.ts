import { z } from "zod";

export const chatbotRequestSchema = z
  .object({
    message: z
      .string()
      .trim()
      .min(2, "Please enter a question.")
      .max(500, "Please keep your question under 500 characters."),
  })
  .strict();
