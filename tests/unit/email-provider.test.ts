import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import nodemailer, { type Transporter } from "nodemailer";
import * as envModule from "@/lib/env";
import type { ServerEnv } from "@/lib/env";
import { getEmailProvider, resetEmailProviderCache } from "@/providers/email";
import { MockEmailProvider } from "@/providers/email/mock.provider";
import { SmtpEmailProvider } from "@/providers/email/smtp.provider";
import { renderPaymentConfirmationEmail } from "@/providers/email/templates/branded";

function makeEnv(overrides: Partial<ServerEnv> = {}): ServerEnv {
  return {
    NODE_ENV: "test",
    APP_URL: "http://localhost:3000",
    ALLOWED_ORIGINS: "http://localhost:3000",
    LOG_LEVEL: "info",
    DATABASE_URL: "postgresql://navasrushti:navasrushti_dev@localhost:5432/navasrushti_test",
    SESSION_SECRET: "a".repeat(32),
    OTP_PEPPER: "b".repeat(32),
    CSRF_SECRET: "c".repeat(32),
    QR_SIGNING_SECRET: "d".repeat(32),
    FILE_SIGNING_SECRET: "e".repeat(32),
    PII_HASH_PEPPER: "f".repeat(32),
    STORAGE_DRIVER: "local",
    PRIVATE_STORAGE_DIR: "./storage/private",
    ALLOW_MOCK_PROVIDERS: true,
    EMAIL_FROM: "navasrushti@sreenidhi.edu.in",
    SMTP_HOST: "",
    SMTP_PORT: 587,
    SMTP_SECURE: false,
    SMTP_USER: "",
    SMTP_PASS: "",
    EMAIL_DAILY_QUOTA: 500,
    GROK_BASE_URL: "https://api.x.ai/v1",
    GROK_MODEL: "grok-3-mini",
    CHATBOT_DAILY_BUDGET_USD: 5,
    PG_BOSS_SCHEMA: "pgboss",
    WORKER_CONCURRENCY: 4,
    ...overrides,
  };
}

describe("email provider selection and SMTP transport", () => {
  beforeEach(() => {
    resetEmailProviderCache();
  });

  afterEach(() => {
    resetEmailProviderCache();
    vi.restoreAllMocks();
  });

  it("uses MockEmailProvider when SMTP_HOST is absent and ALLOW_MOCK_PROVIDERS=true", () => {
    vi.spyOn(envModule, "getEnv").mockReturnValue(
      makeEnv({ SMTP_HOST: "", ALLOW_MOCK_PROVIDERS: true }),
    );

    const provider = getEmailProvider();
    expect(provider).toBeInstanceOf(MockEmailProvider);
  });

  it("throws when SMTP_HOST is absent and ALLOW_MOCK_PROVIDERS=false", () => {
    vi.spyOn(envModule, "getEnv").mockReturnValue(
      makeEnv({ SMTP_HOST: "", ALLOW_MOCK_PROVIDERS: false }),
    );

    expect(() => getEmailProvider()).toThrow(
      "Email provider is not configured and mock providers are disabled.",
    );
  });

  it("selects SmtpEmailProvider for Mailpit without username or password", () => {
    const createTransportSpy = vi.spyOn(nodemailer, "createTransport");
    vi.spyOn(envModule, "getEnv").mockReturnValue(
      makeEnv({
        SMTP_HOST: "localhost",
        SMTP_PORT: 1025,
        SMTP_SECURE: false,
        SMTP_USER: "",
        SMTP_PASS: "",
      }),
    );

    const provider = getEmailProvider();
    expect(provider).toBeInstanceOf(SmtpEmailProvider);
    expect(createTransportSpy).toHaveBeenCalledWith({
      host: "localhost",
      port: 1025,
      secure: false,
    });
  });

  it("selects SmtpEmailProvider for Gmail with app password auth", () => {
    const createTransportSpy = vi.spyOn(nodemailer, "createTransport");
    vi.spyOn(envModule, "getEnv").mockReturnValue(
      makeEnv({
        SMTP_HOST: "smtp.gmail.com",
        SMTP_PORT: 587,
        SMTP_SECURE: false,
        SMTP_USER: "navasrushti@sreenidhi.edu.in",
        SMTP_PASS: "test-app-password",
      }),
    );

    const provider = getEmailProvider();
    expect(provider).toBeInstanceOf(SmtpEmailProvider);
    expect(createTransportSpy).toHaveBeenCalledWith({
      host: "smtp.gmail.com",
      port: 587,
      secure: false,
      auth: {
        user: "navasrushti@sreenidhi.edu.in",
        pass: "test-app-password",
      },
    });
  });

  it("rejects partial SMTP credentials (user without pass)", () => {
    expect(
      () =>
        new SmtpEmailProvider({
          host: "smtp.gmail.com",
          port: 587,
          secure: false,
          from: "navasrushti@sreenidhi.edu.in",
          user: "navasrushti@sreenidhi.edu.in",
          pass: "",
        }),
    ).toThrow("Both SMTP_USER and SMTP_PASS must be set together");
  });

  it("sends email via Nodemailer transporter and returns messageId", async () => {
    const sendMail = vi.fn().mockResolvedValue({
      messageId: "<msg-123@sreenidhi.edu.in>",
      accepted: ["lead@example.com"],
    });

    const provider = new SmtpEmailProvider(
      {
        host: "localhost",
        port: 1025,
        secure: false,
        from: "navasrushti@sreenidhi.edu.in",
      },
      { sendMail } as unknown as Transporter,
    );

    const result = await provider.send({
      to: "lead@example.com",
      subject: "Test Subject",
      html: "<p>Hello</p>",
      text: "Hello",
      dedupeKey: "dedupe-1",
    });

    expect(result).toEqual({
      providerMessageId: "<msg-123@sreenidhi.edu.in>",
      accepted: true,
    });
    expect(sendMail).toHaveBeenCalledWith({
      from: "navasrushti@sreenidhi.edu.in",
      to: "lead@example.com",
      subject: "Test Subject",
      html: "<p>Hello</p>",
      text: "Hello",
      headers: { "X-NS27-Dedupe-Key": "dedupe-1" },
    });
  });

  it("renders free-event confirmation email without Paid or amount text", () => {
    const rendered = renderPaymentConfirmationEmail({
      leadName: "Asha",
      teamName: "Zero Fee Builders",
      teamCode: "NS27-HK-9001",
      eventName: "36-Hour National Hackathon",
      isFree: true,
      whatsappCommunityUrl: "https://chat.whatsapp.com/RealFreeGroup123",
    });

    expect(rendered.html).toContain("is confirmed.");
    expect(rendered.html).toContain("https://chat.whatsapp.com/RealFreeGroup123");
    expect(rendered.html).not.toMatch(/amount paid|₹0|INR 0|payment/i);
    expect(rendered.text).not.toMatch(/amount paid|₹0|INR 0|payment/i);
    expect(rendered.text).toContain("https://chat.whatsapp.com/RealFreeGroup123");
  });
});
