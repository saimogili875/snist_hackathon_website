import QRCode from "qrcode";
import { getEnv } from "@/lib/env";
import { AppError } from "@/lib/errors";

export const MAX_PAYMENT_SCREENSHOT_BYTES = 2 * 1024 * 1024; // 2 MB

export interface UpiPayeeConfig {
  vpa: string;
  payeeName: string;
}

export function getUpiConfig(): UpiPayeeConfig {
  const env = getEnv();
  return {
    vpa: env.UPI_VPA || "9441714975-2@ybl",
    payeeName: env.UPI_PAYEE_NAME || "NAVASRUSHTI",
  };
}

export function buildUpiPaymentUri(params: {
  vpa: string;
  payeeName: string;
  amountPaise: number;
  teamCode: string;
  note?: string;
}): string {
  const amount =
    params.amountPaise % 100 === 0
      ? String(params.amountPaise / 100)
      : (params.amountPaise / 100).toFixed(2);
  const note = params.note ?? params.teamCode;
  return (
    `upi://pay?pa=${encodeURIComponent(params.vpa)}` +
    `&pn=${encodeURIComponent(params.payeeName)}` +
    `&am=${encodeURIComponent(amount)}` +
    `&cu=INR` +
    `&tn=${encodeURIComponent(note)}`
  );
}

export function buildUpiFallbackUri(params: {
  vpa: string;
  payeeName: string;
  teamCode: string;
  note?: string;
}): string {
  const note = params.note ?? params.teamCode;
  return (
    `upi://pay?pa=${encodeURIComponent(params.vpa)}` +
    `&pn=${encodeURIComponent(params.payeeName)}` +
    `&cu=INR` +
    `&tn=${encodeURIComponent(note)}`
  );
}

export async function generateUpiQrDataUrl(uri: string): Promise<string> {
  return QRCode.toDataURL(uri, {
    width: 260,
    margin: 2,
    errorCorrectionLevel: "M",
  });
}

export type AllowedScreenshotMime = "image/png" | "image/jpeg";

export function detectScreenshotMimeType(buffer: Buffer): AllowedScreenshotMime | null {
  if (buffer.length < 8) return null;

  // PNG magic bytes: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return "image/png";
  }

  // JPEG magic bytes: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return "image/jpeg";
  }

  return null;
}

export function validateScreenshotBuffer(buffer: Buffer): {
  mimeType: AllowedScreenshotMime;
  sizeBytes: number;
} {
  if (!buffer || buffer.length === 0) {
    throw new AppError(400, "SCREENSHOT_REQUIRED", "Payment screenshot is required.");
  }
  if (buffer.length > MAX_PAYMENT_SCREENSHOT_BYTES) {
    throw new AppError(
      400,
      "SCREENSHOT_TOO_LARGE",
      "Payment screenshot must be 2 MB or smaller.",
    );
  }
  const mimeType = detectScreenshotMimeType(buffer);
  if (!mimeType) {
    throw new AppError(
      400,
      "INVALID_SCREENSHOT_TYPE",
      "Payment screenshot must be a valid PNG or JPEG image.",
    );
  }
  return { mimeType, sizeBytes: buffer.length };
}
