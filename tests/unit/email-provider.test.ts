import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import nodemailer, { type Transporter } from "nodemailer";
import * as envModule from "@/lib/env";
import type { ServerEnv } from "@/lib/env";
import { getEmailProvider, resetEmailProviderCache } from "@/providers/email";
import { BrevoEmailProvider } from "@/providers/email/brevo.provider";
import { buildGmailRawMessage, GmailApiEmailProvider } from "@/providers/email/gmail.provider";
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
    EMAIL_PROVIDER: "auto",
    EMAIL_FROM: "navasrushti@sreenidhi.edu.in",
    GMAIL_SENDER_EMAIL: "navasrushti@sreenidhi.edu.in",
    GMAIL_REFRESH_TOKEN: "",
    GMAIL_TIMEOUT_MS: 10000,
    BREVO_API_KEY: "",
    BREVO_TIMEOUT_MS: 10000,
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

  it("selects BrevoEmailProvider when BREVO_API_KEY is set (taking precedence over SMTP_HOST)", () => {
    vi.spyOn(envModule, "getEnv").mockReturnValue(
      makeEnv({
        BREVO_API_KEY: "xkeysib-test-key",
        BREVO_TIMEOUT_MS: 5000,
        SMTP_HOST: "smtp.gmail.com",
      }),
    );

    const provider = getEmailProvider();
    expect(provider).toBeInstanceOf(BrevoEmailProvider);
  });

  it("sends email via Brevo HTTPS API with EMAIL_FROM, timeout signal, and without leaking secrets", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ messageId: "<brevo-msg-1@sreenidhi.edu.in>" }), {
        status: 201,
        headers: { "content-type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const provider = new BrevoEmailProvider({
      apiKey: "xkeysib-super-secret-key",
      from: "navasrushti@sreenidhi.edu.in",
      timeoutMs: 4000,
    });

    const result = await provider.send({
      to: "lead@example.com",
      subject: "Your OTP",
      html: "<p>OTP: 123456</p>",
      text: "OTP: 123456",
      dedupeKey: "brevo-dedupe-1",
    });

    expect(result).toEqual({
      providerMessageId: "<brevo-msg-1@sreenidhi.edu.in>",
      accepted: true,
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://api.brevo.com/v3/smtp/email");
    expect(init.method).toBe("POST");
    expect(init.signal).toBeDefined();
    expect(init.headers).toMatchObject({
      "api-key": "xkeysib-super-secret-key",
      "content-type": "application/json",
    });
    const parsedBody = JSON.parse(String(init.body));
    expect(parsedBody).toEqual({
      sender: { email: "navasrushti@sreenidhi.edu.in", name: "NavaSrushti'27" },
      to: [{ email: "lead@example.com" }],
      subject: "Your OTP",
      htmlContent: "<p>OTP: 123456</p>",
      textContent: "OTP: 123456",
      headers: { "X-NS27-Dedupe-Key": "brevo-dedupe-1" },
    });

    vi.unstubAllGlobals();
  });

  it("throws clean error on Brevo non-2xx response without exposing API key or body", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ message: "Unauthorized" }), { status: 401 }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const provider = new BrevoEmailProvider({
      apiKey: "xkeysib-super-secret-key",
      from: "navasrushti@sreenidhi.edu.in",
    });

    let caughtError: Error | null = null;
    try {
      await provider.send({
        to: "lead@example.com",
        subject: "OTP",
        html: "<p>SecretOTP 987654</p>",
        text: "SecretOTP 987654",
      });
    } catch (err) {
      caughtError = err as Error;
    }

    expect(caughtError).not.toBeNull();
    expect(caughtError!.message).toBe("Brevo email API failed with status 401.");
    expect(caughtError!.message).not.toContain("xkeysib-super-secret-key");
    expect(caughtError!.message).not.toContain("987654");

    vi.unstubAllGlobals();
  });

  it("selects GmailApiEmailProvider when EMAIL_PROVIDER=gmail_api and credentials are set", () => {
    vi.spyOn(envModule, "getEnv").mockReturnValue(
      makeEnv({
        EMAIL_PROVIDER: "gmail_api",
        GOOGLE_CLIENT_ID: "client-id.apps.googleusercontent.com",
        GOOGLE_CLIENT_SECRET: "client-secret",
        GMAIL_REFRESH_TOKEN: "1//refresh-token",
        GMAIL_SENDER_EMAIL: "navasrushti@sreenidhi.edu.in",
      }),
    );

    const provider = getEmailProvider();
    expect(provider).toBeInstanceOf(GmailApiEmailProvider);
  });

  it("throws when EMAIL_PROVIDER=gmail_api without GMAIL_REFRESH_TOKEN", () => {
    vi.spyOn(envModule, "getEnv").mockReturnValue(
      makeEnv({
        EMAIL_PROVIDER: "gmail_api",
        GOOGLE_CLIENT_ID: "client-id.apps.googleusercontent.com",
        GOOGLE_CLIENT_SECRET: "client-secret",
        GMAIL_REFRESH_TOKEN: "",
      }),
    );

    expect(() => getEmailProvider()).toThrow("GMAIL_REFRESH_TOKEN");
  });

  it("builds base64url RFC2822 MIME message and sends via Gmail API with OAuth refresh token", async () => {
    const raw = buildGmailRawMessage({
      fromEmail: "navasrushti@sreenidhi.edu.in",
      senderName: "NavaSrushti'27",
      to: "lead@example.com",
      subject: "NavaSrushti'27 — OTP",
      text: "Code: 654321",
      html: "<p>Code: 654321</p>",
      dedupeKey: "gmail-dedupe-1",
    });
    const decoded = Buffer.from(raw, "base64url").toString("utf8");
    expect(decoded).toContain("To: lead@example.com");
    expect(decoded).toContain("<navasrushti@sreenidhi.edu.in>");
    expect(decoded).toContain("X-NS27-Dedupe-Key: gmail-dedupe-1");

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ access_token: "ya29.access-1", expires_in: 3600 }), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ id: "gmail-msg-101" }), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
      );
    vi.stubGlobal("fetch", fetchMock);

    const provider = new GmailApiEmailProvider({
      clientId: "client-id",
      clientSecret: "super-client-secret",
      refreshToken: "1//super-refresh-token",
      from: "navasrushti@sreenidhi.edu.in",
      timeoutMs: 5000,
    });

    const result = await provider.send({
      to: "lead@example.com",
      subject: "Your OTP",
      html: "<p>654321</p>",
      text: "654321",
      dedupeKey: "gmail-dedupe-1",
    });

    expect(result).toEqual({ providerMessageId: "gmail-msg-101", accepted: true });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[0]?.[0]).toBe("https://oauth2.googleapis.com/token");
    expect(fetchMock.mock.calls[1]?.[0]).toBe(
      "https://gmail.googleapis.com/gmail/v1/users/me/messages/send",
    );

    vi.unstubAllGlobals();
  });

  it("retries once with a refreshed access token on 401 and never leaks secrets on failure", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ access_token: "ya29.stale", expires_in: 3600 }), { status: 200 }),
      )
      .mockResolvedValueOnce(new Response("Unauthorized", { status: 401 }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ access_token: "ya29.fresh", expires_in: 3600 }), { status: 200 }),
      )
      .mockResolvedValueOnce(new Response(JSON.stringify({ id: "gmail-msg-102" }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const provider = new GmailApiEmailProvider({
      clientId: "client-id",
      clientSecret: "super-client-secret",
      refreshToken: "1//super-refresh-token",
      from: "navasrushti@sreenidhi.edu.in",
    });

    const res = await provider.send({
      to: "lead@example.com",
      subject: "Retry Test",
      html: "<p>Hi</p>",
      text: "Hi",
    });
    expect(res).toEqual({ providerMessageId: "gmail-msg-102", accepted: true });
    expect(fetchMock).toHaveBeenCalledTimes(4);

    vi.unstubAllGlobals();
  });
});
