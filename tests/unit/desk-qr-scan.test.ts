import { describe, expect, it } from "vitest";
import { extractQrTokenFromScan } from "@/modules/checkin/scan-format";

describe("extractQrTokenFromScan", () => {
  const validToken = "ns27.11111111-1111-4111-8111-111111111111.0123456789abcdef0123456789abcdef";

  it("accepts and trims valid opaque ns27 QR tokens", () => {
    expect(extractQrTokenFromScan(validToken)).toBe(validToken);
    expect(extractQrTokenFromScan(`  ${validToken}\n`)).toBe(validToken);
  });

  it("rejects non-ns27 payloads, URLs, XSS strings, wrong signature length, and oversized input", () => {
    expect(extractQrTokenFromScan("")).toBeNull();
    expect(extractQrTokenFromScan("https://evil.example/qr?token=123")).toBeNull();
    expect(extractQrTokenFromScan("<script>alert(1)</script>")).toBeNull();
    expect(extractQrTokenFromScan("ns27.short.0123")).toBeNull();
    expect(extractQrTokenFromScan("ns27.11111111-1111-4111-8111-111111111111.ZZZZ")).toBeNull();
    expect(extractQrTokenFromScan(`${validToken}${"a".repeat(100)}`)).toBeNull();
  });
});

