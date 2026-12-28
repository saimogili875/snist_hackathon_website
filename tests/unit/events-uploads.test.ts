import { describe, expect, it } from "vitest";
import {
  MAX_UPLOAD_BYTES,
  signFileDownloadUrl,
  validateSubmissionUpload,
  verifyFileDownloadSignature,
} from "@/modules/events/upload-validation";
import { safeHttpsUrlSchema, submissionTextOrUrlSchema } from "@/modules/events/schemas";
import { deriveQrTokenFromId, issueOpaqueQrToken, verifyOpaqueQrTokenFormat } from "@/modules/checkin/qr-token";

process.env.DATABASE_URL ??= "postgresql://u:p@localhost:5432/db";
process.env.SESSION_SECRET ??= "s".repeat(64);
process.env.OTP_PEPPER ??= "o".repeat(64);
process.env.CSRF_SECRET ??= "c".repeat(64);
process.env.QR_SIGNING_SECRET ??= "q".repeat(64);
process.env.FILE_SIGNING_SECRET ??= "f".repeat(64);
process.env.PII_HASH_PEPPER ??= "h".repeat(64);

describe("submission upload validation & signed download links", () => {
  it("accepts genuine PDF and PPTX magic bytes with random UUID storage keys", () => {
    const pdf = validateSubmissionUpload({
      fileName: "../../evil deck.pdf",
      declaredMime: "application/pdf",
      bytes: Buffer.from("%PDF-1.7\nhello"),
    });
    expect(pdf.storageKey).toMatch(/^[a-f0-9-]{36}\.pdf$/);
    expect(pdf.safeOriginalName).not.toContain("..");

    const pptx = validateSubmissionUpload({
      fileName: "pitch.pptx",
      declaredMime: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
      bytes: Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x00, 0x00]),
    });
    expect(pptx.storageKey).toMatch(/^[a-f0-9-]{36}\.pptx$/);
  });

  it("rejects spoofed HTML/script disguised as .pdf, disallowed extensions, and oversized files", () => {
    expect(() =>
      validateSubmissionUpload({
        fileName: "xss.pdf",
        declaredMime: "application/pdf",
        bytes: Buffer.from("<script>alert(1)</script>"),
      }),
    ).toThrow(/not a valid PDF/i);

    expect(() =>
      validateSubmissionUpload({
        fileName: "payload.svg",
        declaredMime: "image/svg+xml",
        bytes: Buffer.from("<svg/>"),
      }),
    ).toThrow(/Only PDF/i);

    expect(() =>
      validateSubmissionUpload({
        fileName: "huge.pdf",
        declaredMime: "application/pdf",
        bytes: Buffer.alloc(MAX_UPLOAD_BYTES + 1, 0x25),
      }),
    ).toThrow(/10 MB/i);
  });

  it("signs and verifies time-limited file download URLs", () => {
    const key = "11111111-1111-4111-8111-111111111111.pdf";
    const url = signFileDownloadUrl(key, 120);
    const parsed = new URL(url, "http://localhost");
    expect(
      verifyFileDownloadSignature(key, parsed.searchParams.get("exp"), parsed.searchParams.get("sig")),
    ).toBe(true);
    expect(
      verifyFileDownloadSignature("other.pdf", parsed.searchParams.get("exp"), parsed.searchParams.get("sig")),
    ).toBe(false);
    expect(
      verifyFileDownloadSignature(key, "1000", parsed.searchParams.get("sig")),
    ).toBe(false);
  });
});

describe("submission URLs & opaque QR roundtrip", () => {
  it("allows only https:// submission URLs and blocks javascript: / http:", () => {
    expect(safeHttpsUrlSchema.safeParse("https://github.com/org/repo").success).toBe(true);
    expect(safeHttpsUrlSchema.safeParse("javascript:alert(1)").success).toBe(false);
    expect(safeHttpsUrlSchema.safeParse("http://insecure.example").success).toBe(false);
    expect(
      submissionTextOrUrlSchema.safeParse({ type: "GITHUB", url: "https://github.com/a/b" }).success,
    ).toBe(true);
    expect(submissionTextOrUrlSchema.safeParse({ type: "GITHUB" }).success).toBe(false);
  });

  it("derives and verifies HMAC-signed opaque QR tokens deterministically by UUID", () => {
    const issued = issueOpaqueQrToken();
    const rederived = deriveQrTokenFromId(issued.qrTokenId);
    expect(rederived.rawToken).toBe(issued.rawToken);
    expect(rederived.tokenHash).toBe(issued.tokenHash);
    expect(verifyOpaqueQrTokenFormat(issued.rawToken).valid).toBe(true);
    expect(verifyOpaqueQrTokenFormat(`${issued.rawToken}x`).valid).toBe(false);
  });
});
