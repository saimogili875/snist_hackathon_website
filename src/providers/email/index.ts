import { getEnv } from "@/lib/env";
import { BrevoEmailProvider } from "@/providers/email/brevo.provider";
import { GmailApiEmailProvider } from "@/providers/email/gmail.provider";
import type { EmailProvider } from "@/providers/email/interface";
import { MockEmailProvider } from "@/providers/email/mock.provider";
import { SmtpEmailProvider } from "@/providers/email/smtp.provider";

let cachedProvider: EmailProvider | null = null;
let testOverrideProvider: EmailProvider | null = null;

function createGmailProviderFromEnv(env: ReturnType<typeof getEnv>): GmailApiEmailProvider {
  const clientId = env.GOOGLE_CLIENT_ID?.trim() ?? "";
  const clientSecret = env.GOOGLE_CLIENT_SECRET?.trim() ?? "";
  const refreshToken = env.GMAIL_REFRESH_TOKEN?.trim() ?? "";
  if (!clientId || !clientSecret || !refreshToken) {
    throw new Error(
      "Gmail API email provider requires GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, and GMAIL_REFRESH_TOKEN.",
    );
  }
  return new GmailApiEmailProvider({
    clientId,
    clientSecret,
    refreshToken,
    from: env.GMAIL_SENDER_EMAIL?.trim() || env.EMAIL_FROM,
    timeoutMs: env.GMAIL_TIMEOUT_MS,
  });
}

/**
 * Returns the configured email provider.
 * Supports explicit `EMAIL_PROVIDER` (`gmail_api`, `brevo`, `smtp`, `mock`) or `auto`:
 * 1. Explicit test override (setEmailProviderForTest)
 * 2. GmailApiEmailProvider when GOOGLE_CLIENT_ID + GOOGLE_CLIENT_SECRET + GMAIL_REFRESH_TOKEN are set
 * 3. BrevoEmailProvider (HTTPS API) when BREVO_API_KEY is set
 * 4. SmtpEmailProvider when SMTP_HOST is configured (Gmail or local Mailpit)
 * 5. MockEmailProvider when ALLOW_MOCK_PROVIDERS=true
 */
export function getEmailProvider(): EmailProvider {
  if (testOverrideProvider) return testOverrideProvider;
  if (cachedProvider) return cachedProvider;
  const env = getEnv();

  if (env.EMAIL_PROVIDER === "gmail_api") {
    cachedProvider = createGmailProviderFromEnv(env);
    return cachedProvider;
  }

  if (env.EMAIL_PROVIDER === "brevo") {
    if (!env.BREVO_API_KEY?.trim()) {
      throw new Error("EMAIL_PROVIDER=brevo requires BREVO_API_KEY.");
    }
    cachedProvider = new BrevoEmailProvider({
      apiKey: env.BREVO_API_KEY.trim(),
      from: env.EMAIL_FROM,
      timeoutMs: env.BREVO_TIMEOUT_MS,
    });
    return cachedProvider;
  }

  if (env.EMAIL_PROVIDER === "smtp") {
    if (!env.SMTP_HOST?.trim()) {
      throw new Error("EMAIL_PROVIDER=smtp requires SMTP_HOST.");
    }
    cachedProvider = new SmtpEmailProvider({
      host: env.SMTP_HOST.trim(),
      port: env.SMTP_PORT,
      secure: env.SMTP_SECURE,
      from: env.EMAIL_FROM,
      user: env.SMTP_USER,
      pass: env.SMTP_PASS,
    });
    return cachedProvider;
  }

  if (env.EMAIL_PROVIDER === "mock") {
    if (!env.ALLOW_MOCK_PROVIDERS) {
      throw new Error("EMAIL_PROVIDER=mock cannot be used when ALLOW_MOCK_PROVIDERS=false.");
    }
    cachedProvider = new MockEmailProvider();
    return cachedProvider;
  }

  // auto selection
  if (
    env.GOOGLE_CLIENT_ID?.trim() &&
    env.GOOGLE_CLIENT_SECRET?.trim() &&
    env.GMAIL_REFRESH_TOKEN?.trim()
  ) {
    cachedProvider = createGmailProviderFromEnv(env);
    return cachedProvider;
  }

  if (env.BREVO_API_KEY && env.BREVO_API_KEY.trim().length > 0) {
    cachedProvider = new BrevoEmailProvider({
      apiKey: env.BREVO_API_KEY.trim(),
      from: env.EMAIL_FROM,
      timeoutMs: env.BREVO_TIMEOUT_MS,
    });
    return cachedProvider;
  }

  if (env.SMTP_HOST && env.SMTP_HOST.trim().length > 0) {
    cachedProvider = new SmtpEmailProvider({
      host: env.SMTP_HOST.trim(),
      port: env.SMTP_PORT,
      secure: env.SMTP_SECURE,
      from: env.EMAIL_FROM,
      user: env.SMTP_USER,
      pass: env.SMTP_PASS,
    });
    return cachedProvider;
  }

  if (!env.ALLOW_MOCK_PROVIDERS) {
    throw new Error("Email provider is not configured and mock providers are disabled.");
  }

  cachedProvider = new MockEmailProvider();
  return cachedProvider;
}

export function resetEmailProviderCache(): void {
  cachedProvider = null;
}

export function setEmailProviderForTest(provider: EmailProvider | null): void {
  testOverrideProvider = provider;
  cachedProvider = null;
}
