import { getEnv } from "@/lib/env";
import type { EmailProvider } from "@/providers/email/interface";
import { MockEmailProvider } from "@/providers/email/mock.provider";

let cachedProvider: EmailProvider | null = null;

/**
 * Returns the configured email provider.
 * Uses MockEmailProvider only when SMTP credentials are absent AND ALLOW_MOCK_PROVIDERS=true.
 */
export function getEmailProvider(): EmailProvider {
  if (cachedProvider) return cachedProvider;
  const env = getEnv();

  if (env.SMTP_HOST && env.SMTP_USER && env.SMTP_PASS) {
    // Full SMTP/Gmail transport wired in Phase 7 when SMTP credentials are configured.
    throw new Error(
      "SMTP transport is configured via env but Gmail/SMTP adapter will be activated in Phase 7.",
    );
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
