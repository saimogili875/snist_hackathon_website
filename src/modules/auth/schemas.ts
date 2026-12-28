import { z } from "zod";
import { OtpPurpose } from "@prisma/client";

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .email("Enter a valid email address.")
  .max(254, "Email address is too long.");

export const passwordSchema = z
  .string()
  .min(10, "Password must be at least 10 characters.")
  .max(128, "Password must be at most 128 characters.");

export const otpCodeSchema = z
  .string()
  .trim()
  .regex(/^\d{6}$/, "OTP must be exactly 6 digits.");

export const sendOtpSchema = z.object({
  email: emailSchema,
  purpose: z.nativeEnum(OtpPurpose),
});

export const verifyOtpSchema = z.object({
  email: emailSchema,
  purpose: z.nativeEnum(OtpPurpose),
  code: otpCodeSchema,
});

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "Password is required.").max(128),
});

export const resetPasswordSchema = z.object({
  email: emailSchema,
  verificationToken: z.string().min(20).max(512),
  newPassword: passwordSchema,
});

export const withdrawConsentSchema = z.object({
  channel: z.enum(["WHATSAPP", "EMAIL"]),
  purpose: z.enum(["PAYMENT_REMINDERS", "EVENT_UPDATES"]).default("PAYMENT_REMINDERS"),
});

export type SendOtpInput = z.infer<typeof sendOtpSchema>;
export type VerifyOtpInput = z.infer<typeof verifyOtpSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
