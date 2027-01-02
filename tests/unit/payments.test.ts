import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { PaymentSubmissionStatus, TeamStatus } from "@prisma/client";
import {
  canSubmitUpiPayment,
  isSubmissionReviewable,
  resolveTeamStatusAfterAdminReview,
  resolveTeamStatusAfterUpiSubmit,
} from "@/modules/payments/state-machine";
import {
  adminReviewPaymentSchema,
  submitUpiPaymentSchema,
} from "@/modules/payments/schemas";
import {
  formatAmountInr,
  sanitizeCommunityUrl,
} from "@/modules/payments/settlement";
import {
  buildUpiFallbackUri,
  buildUpiPaymentUri,
  detectScreenshotMimeType,
  generateUpiQrDataUrl,
  MAX_PAYMENT_SCREENSHOT_BYTES,
  validateScreenshotBuffer,
} from "@/modules/payments/upi";
import { renderPaymentConfirmationEmail } from "@/providers/email/templates/branded";
import { compressPaymentScreenshot, TARGET_SCREENSHOT_BYTES } from "@/lib/compress-image";

describe("UPI payment state machine", () => {
  it("allows UPI submission only when team is INCOMPLETE", () => {
    expect(canSubmitUpiPayment(TeamStatus.INCOMPLETE)).toBe(true);
    expect(canSubmitUpiPayment(TeamStatus.PAYMENT_PENDING)).toBe(false);
    expect(canSubmitUpiPayment(TeamStatus.PAID)).toBe(false);
    expect(canSubmitUpiPayment(TeamStatus.ON_HOLD)).toBe(false);
    expect(canSubmitUpiPayment(TeamStatus.REJECTED)).toBe(false);
  });

  it("moves INCOMPLETE to PAYMENT_PENDING on submit and preserves admin decisions on review", () => {
    expect(resolveTeamStatusAfterUpiSubmit(TeamStatus.INCOMPLETE)).toBe(TeamStatus.PAYMENT_PENDING);
    expect(resolveTeamStatusAfterUpiSubmit(TeamStatus.PAID)).toBe(TeamStatus.PAID);

    expect(resolveTeamStatusAfterAdminReview(TeamStatus.PAYMENT_PENDING, "APPROVE")).toBe(TeamStatus.PAID);
    expect(resolveTeamStatusAfterAdminReview(TeamStatus.PAYMENT_PENDING, "REJECT")).toBe(TeamStatus.INCOMPLETE);
    expect(resolveTeamStatusAfterAdminReview(TeamStatus.ON_HOLD, "APPROVE")).toBe(TeamStatus.ON_HOLD);
    expect(resolveTeamStatusAfterAdminReview(TeamStatus.REJECTED, "APPROVE")).toBe(TeamStatus.REJECTED);
    expect(resolveTeamStatusAfterAdminReview(TeamStatus.PAID, "REJECT")).toBe(TeamStatus.PAID);
  });

  it("marks only SUBMITTED rows as reviewable", () => {
    expect(isSubmissionReviewable(PaymentSubmissionStatus.SUBMITTED)).toBe(true);
    expect(isSubmissionReviewable(PaymentSubmissionStatus.APPROVED)).toBe(false);
    expect(isSubmissionReviewable(PaymentSubmissionStatus.REJECTED)).toBe(false);
  });
});

describe("UPI payment validation, URI & QR generation", () => {
  it("accepts optional or 12-digit numeric UTR and rejects client-supplied amount/status", () => {
    expect(submitUpiPaymentSchema.safeParse({}).success).toBe(true);
    expect(submitUpiPaymentSchema.safeParse({ utr: "" }).success).toBe(true);
    expect(submitUpiPaymentSchema.safeParse({ utr: "412345678901" }).success).toBe(true);
    expect(submitUpiPaymentSchema.safeParse({ utr: "12345" }).success).toBe(false);
    expect(submitUpiPaymentSchema.safeParse({ utr: "41234567890a" }).success).toBe(false);
    expect(
      submitUpiPaymentSchema.safeParse({ utr: "412345678901", amountPaise: 1 }).success,
    ).toBe(false);
    expect(
      submitUpiPaymentSchema.safeParse({ utr: "412345678901", status: "PAID" }).success,
    ).toBe(false);
  });

  it("requires a reason on REJECT in adminReviewPaymentSchema", () => {
    expect(adminReviewPaymentSchema.safeParse({ action: "APPROVE" }).success).toBe(true);
    expect(adminReviewPaymentSchema.safeParse({ action: "REJECT" }).success).toBe(false);
    expect(adminReviewPaymentSchema.safeParse({ action: "REJECT", reason: "no" }).success).toBe(false);
    expect(
      adminReviewPaymentSchema.safeParse({ action: "REJECT", reason: "UTR not found in bank statement" }).success,
    ).toBe(true);
  });

  it("builds URL-encoded UPI payment and fallback URIs and generates QR data URLs", async () => {
    const uri = buildUpiPaymentUri({
      vpa: "9441714975-2@ybl",
      payeeName: "NAVASRUSHTI",
      amountPaise: 199900,
      teamCode: "NS27-HK-0001",
      note: "NavaSrushti27 Hackathon Registration",
    });
    expect(uri).toBe(
      "upi://pay?pa=9441714975-2%40ybl&pn=NAVASRUSHTI&am=1999&cu=INR&tn=NavaSrushti27%20Hackathon%20Registration",
    );

    const fallback = buildUpiFallbackUri({
      vpa: "9441714975-2@ybl",
      payeeName: "NAVASRUSHTI",
      teamCode: "NS27-HK-0001",
      note: "NavaSrushti27 Hackathon Registration",
    });
    expect(fallback).not.toContain("&am=");

    const dataUrl = await generateUpiQrDataUrl(uri);
    expect(dataUrl.startsWith("data:image/png;base64,")).toBe(true);
  });

  it("validates PNG/JPEG magic bytes and 2 MB size limit", () => {
    const pngHeader = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x01]);
    const jpgHeader = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46]);
    const pdfHeader = Buffer.from("%PDF-1.4\n...");

    expect(detectScreenshotMimeType(pngHeader)).toBe("image/png");
    expect(detectScreenshotMimeType(jpgHeader)).toBe("image/jpeg");
    expect(detectScreenshotMimeType(pdfHeader)).toBeNull();

    expect(validateScreenshotBuffer(pngHeader)).toEqual({
      mimeType: "image/png",
      sizeBytes: pngHeader.length,
    });
    expect(() => validateScreenshotBuffer(pdfHeader)).toThrow(/PNG or JPEG/i);
    expect(() => validateScreenshotBuffer(Buffer.alloc(0))).toThrow(/required/i);

    const oversized = Buffer.concat([pngHeader, Buffer.alloc(MAX_PAYMENT_SCREENSHOT_BYTES)]);
    expect(() => validateScreenshotBuffer(oversized)).toThrow(/2 MB/i);
  });

  it("sanitizes WhatsApp community URLs and never leaks placeholders", () => {
    expect(sanitizeCommunityUrl(null)).toBeNull();
    expect(sanitizeCommunityUrl("")).toBeNull();
    expect(sanitizeCommunityUrl("https://chat.whatsapp.com/REPLACE_ME_PLACEHOLDER")).toBeNull();
    expect(sanitizeCommunityUrl("not-a-url")).toBeNull();
    expect(sanitizeCommunityUrl("  https://chat.whatsapp.com/AbCdEf123  ")).toBe(
      "https://chat.whatsapp.com/AbCdEf123",
    );
  });

  it("formats INR amounts and renders payment confirmation email with/without community link", () => {
    expect(formatAmountInr(50000, "INR")).toBe("₹500");
    expect(formatAmountInr(100, "INR")).toBe("₹1");

    const withoutLink = renderPaymentConfirmationEmail({
      leadName: "Asha",
      teamName: "Team Alpha",
      teamCode: "NS27-HK-0001",
      eventName: "36-Hour National Hackathon",
      isFree: false,
      amountFormatted: "₹500",
      whatsappCommunityUrl: null,
    });
    expect(withoutLink.text).toContain("Team Alpha");
    expect(withoutLink.text).toContain("₹500");
    expect(withoutLink.text).not.toContain("WhatsApp");

    const withLink = renderPaymentConfirmationEmail({
      leadName: "Asha",
      teamName: "Team Alpha",
      teamCode: "NS27-HK-0001",
      eventName: "36-Hour National Hackathon",
      isFree: true,
      whatsappCommunityUrl: "https://chat.whatsapp.com/RealGroupLink",
    });
    expect(withLink.text).toContain("Registration Confirmed");
    expect(withLink.text).toContain("https://chat.whatsapp.com/RealGroupLink");
  });

  it("includes fallback PhonePe QR image at public/images/payment-qr.png", () => {
    const qrPath = path.resolve(process.cwd(), "public/images/payment-qr.png");
    expect(fs.existsSync(qrPath)).toBe(true);
    expect(fs.statSync(qrPath).size).toBeGreaterThan(0);
  });

  it("keeps PNG/JPEG screenshots <= 300 KB untouched in compressPaymentScreenshot", async () => {
    const smallFile = new File([new Uint8Array(1024)], "proof.png", { type: "image/png" });
    const result = await compressPaymentScreenshot(smallFile);
    expect(result).toBe(smallFile);
    expect(TARGET_SCREENSHOT_BYTES).toBe(300 * 1024);
  });
});
