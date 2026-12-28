import { describe, expect, it } from "vitest";
import {
  generateOpaqueToken,
  generateOtp6Digit,
  hashOtpCode,
  hashPassword,
  maskEmail,
  maskPhone,
  normalizeEmail,
  timingSafeEqualStrings,
  verifyDummyPassword,
  verifyPassword,
} from "@/lib/crypto";

describe("crypto utilities", () => {
  it("hashes and verifies passwords with Argon2id", async () => {
    const hashed = await hashPassword("StrongPass!2027");
    expect(hashed).toMatch(/^\$argon2id\$/);
    expect(await verifyPassword("StrongPass!2027", hashed)).toBe(true);
    expect(await verifyPassword("WrongPass!2027", hashed)).toBe(false);
    expect(await verifyDummyPassword("anything")).toBe(false);
  });

  it("generates 6-digit OTPs and hashes them scoped to purpose and email", () => {
    for (let i = 0; i < 20; i++) {
      expect(generateOtp6Digit()).toMatch(/^\d{6}$/);
    }
    const pepper = "a".repeat(64);
    const h1 = hashOtpCode(pepper, "LEAD_EMAIL_VERIFY", "Lead@SNIST.edu", "123456");
    const h2 = hashOtpCode(pepper, "LEAD_EMAIL_VERIFY", "lead@snist.edu", "123456");
    const h3 = hashOtpCode(pepper, "PASSWORD_RESET", "lead@snist.edu", "123456");
    expect(timingSafeEqualStrings(h1, h2)).toBe(true);
    expect(timingSafeEqualStrings(h1, h3)).toBe(false);
    expect(timingSafeEqualStrings(h1, "short")).toBe(false);
  });

  it("generates opaque tokens and masks PII", () => {
    const t1 = generateOpaqueToken(32);
    const t2 = generateOpaqueToken(32);
    expect(t1).not.toBe(t2);
    expect(t1.length).toBeGreaterThanOrEqual(40);
    expect(normalizeEmail("  User@Example.COM ")).toBe("user@example.com");
    expect(maskPhone("+919441714975")).toBe("+91******4975");
    expect(maskEmail("navasrushti@sreenidhi.edu.in")).toBe("na***@sreenidhi.edu.in");
  });
});
