import { z } from "zod";
import { SubmissionType } from "@prisma/client";

export const lockProblemSchema = z
  .object({
    problemStatementId: z.string().uuid("Invalid problem statement ID."),
  })
  .strict();

export const safeHttpsUrlSchema = z
  .string()
  .trim()
  .url("Enter a valid URL.")
  .max(500)
  .refine((val) => {
    try {
      return new URL(val).protocol === "https:";
    } catch {
      return false;
    }
  }, "Only https:// URLs are permitted.");

export const submissionTextOrUrlSchema = z
  .object({
    type: z.nativeEnum(SubmissionType),
    title: z.string().trim().min(2).max(160).optional(),
    description: z.string().trim().max(4000).optional(),
    url: safeHttpsUrlSchema.optional(),
  })
  .strict()
  .refine((v) => Boolean(v.url || (v.description && v.description.length > 0)), {
    message: "Provide either an https:// link or a written description.",
  });

export const HACKATHON_SUBMISSION_TYPES: readonly SubmissionType[] = [
  SubmissionType.IDEA,
  SubmissionType.PPT,
  SubmissionType.GITHUB,
  SubmissionType.DEMO,
];

export const IDEATHON_SUBMISSION_TYPES: readonly SubmissionType[] = [
  SubmissionType.IDEA,
  SubmissionType.PPT,
  SubmissionType.PROTOTYPE,
];
