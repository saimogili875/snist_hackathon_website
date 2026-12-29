import { getEnv } from "@/lib/env";
import type { EmailProvider } from "@/providers/email/interface";
import { MockEmailProvider } from "@/providers/email/mock.provider";
import { SmtpEmailProvider } from "@/providers/email/smtp.provider";

let cachedProvider: EmailProvider | null = null;
let testOverrideProvider: EmailProvider | null = null;

/**
 * Returns the configured email provider.
 * Uses SmtpEmailProvider whenever SMTP_HOST is configured (supporting both
 * authenticated Gmail/SMTP and unauthenticated local Mailpit).
 * Uses MockEmailProvider only when SMTP_HOST is absent AND ALLOW_MOCK_PROVIDERS=true.
 */
export function getEmailProvider(): EmailProvider {
  if (testOverrideProvider) return testOverrideProvider;
  if (cachedProvider) return cachedProvider;
  const env = getEnv();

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
