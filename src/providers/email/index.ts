import { getEnv } from "@/lib/env";
import { BrevoEmailProvider } from "@/providers/email/brevo.provider";
import type { EmailProvider } from "@/providers/email/interface";
import { MockEmailProvider } from "@/providers/email/mock.provider";
import { SmtpEmailProvider } from "@/providers/email/smtp.provider";

let cachedProvider: EmailProvider | null = null;
let testOverrideProvider: EmailProvider | null = null;

/**
 * Returns the configured email provider.
 * Priority:
 * 1. Explicit test override (setEmailProviderForTest)
 * 2. BrevoEmailProvider (HTTPS API) when BREVO_API_KEY is set
 * 3. SmtpEmailProvider when SMTP_HOST is configured (Gmail or local Mailpit)
 * 4. MockEmailProvider when ALLOW_MOCK_PROVIDERS=true
 */
export function getEmailProvider(): EmailProvider {
  if (testOverrideProvider) return testOverrideProvider;
  if (cachedProvider) return cachedProvider;
  const env = getEnv();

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
