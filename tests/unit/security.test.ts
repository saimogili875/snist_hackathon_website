import { describe, expect, it } from "vitest";
import { sanitizeForLog } from "@/lib/logger";
import { parseEnv } from "@/lib/env";

describe("logger redaction", () => {
  it("redacts secrets, passwords, OTPs, tokens, emails, and phone numbers", () => {
    const out = sanitizeForLog({
      action: "login",
      password: "super-secret-password",
      otp: "123456",
      sessionToken: "tok_abc",
      phoneNumber: "+919441714975",
      email: "student@example.com",
      note: "Called 9441714975 about order",
    });

    expect(out.action).toBe("login");
    expect(out.password).toBe("[REDACTED]");
    expect(out.otp).toBe("[REDACTED]");
    expect(out.sessionToken).toBe("[REDACTED]");
    expect(out.phoneNumber).toBe("[REDACTED]");
    expect(out.email).toBe("[REDACTED]");
    expect(String(out.note)).not.toContain("9441714975");
  });
});

describe("env validation", () => {
  it("rejects ALLOW_MOCK_PROVIDERS=true in production", () => {
    const secret = "x".repeat(64);
    expect(() =>
      parseEnv({
        NODE_ENV: "production",
        DATABASE_URL: "postgresql://u:p@localhost:5432/db",
        SESSION_SECRET: secret,
        OTP_PEPPER: secret,
        CSRF_SECRET: secret,
        QR_SIGNING_SECRET: secret,
        FILE_SIGNING_SECRET: secret,
        PII_HASH_PEPPER: secret,
        ALLOW_MOCK_PROVIDERS: "true",
      }),
    ).toThrow(/ALLOW_MOCK_PROVIDERS/);
  });

  it("rejects short secrets", () => {
    expect(() =>
      parseEnv({
        NODE_ENV: "development",
        DATABASE_URL: "postgresql://u:p@localhost:5432/db",
        SESSION_SECRET: "too-short",
        OTP_PEPPER: "x".repeat(64),
        CSRF_SECRET: "x".repeat(64),
        QR_SIGNING_SECRET: "x".repeat(64),
        FILE_SIGNING_SECRET: "x".repeat(64),
        PII_HASH_PEPPER: "x".repeat(64),
      }),
    ).toThrow(/SESSION_SECRET/);
  });
});
