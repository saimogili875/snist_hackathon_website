import { describe, expect, it } from "vitest";
import { parseEnv } from "@/lib/env";

const baseEnv: NodeJS.ProcessEnv = {
  NODE_ENV: "production",
  APP_URL: "https://navasrushti.in",
  ALLOWED_ORIGINS: "https://navasrushti.in",
  DATABASE_URL: "postgresql://user:pass@localhost:5432/db",
  SESSION_SECRET: "a".repeat(32),
  OTP_PEPPER: "b".repeat(32),
  CSRF_SECRET: "c".repeat(32),
  QR_SIGNING_SECRET: "d".repeat(32),
  FILE_SIGNING_SECRET: "e".repeat(32),
  PII_HASH_PEPPER: "f".repeat(32),
  ALLOW_MOCK_PROVIDERS: "false",
};

describe("UPI environment configuration", () => {
  it("fails in production when UPI_VPA or UPI_PAYEE_NAME is missing", () => {
    expect(() => parseEnv(baseEnv)).toThrow(/UPI_VPA and UPI_PAYEE_NAME are required/);
    expect(() => parseEnv({ ...baseEnv, UPI_VPA: "9441714975-2@ibl" })).toThrow(
      /UPI_VPA and UPI_PAYEE_NAME are required/,
    );
  });

  it("passes in production when both UPI_VPA and UPI_PAYEE_NAME are set", () => {
    const parsed = parseEnv({
      ...baseEnv,
      UPI_VPA: "9441714975-2@ibl",
      UPI_PAYEE_NAME: "REDDEM VENKATA SATEESH REDDY",
    });
    expect(parsed.UPI_VPA).toBe("9441714975-2@ibl");
    expect(parsed.UPI_PAYEE_NAME).toBe("REDDEM VENKATA SATEESH REDDY");
  });
});
