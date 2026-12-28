import { getEnv } from "@/lib/env";
import type { WhatsAppProvider } from "@/providers/whatsapp/interface";
import { WhatsAppCloudApiProvider } from "@/providers/whatsapp/cloud-api.provider";
import {
  MOCK_WHATSAPP_APP_SECRET,
  MockWhatsAppProvider,
} from "@/providers/whatsapp/mock.provider";

let cached: WhatsAppProvider | null = null;

export function getWhatsAppProvider(): WhatsAppProvider {
  if (cached) return cached;
  const env = getEnv();

  if (env.WHATSAPP_ACCESS_TOKEN && env.WHATSAPP_PHONE_NUMBER_ID && env.WHATSAPP_APP_SECRET) {
    cached = new WhatsAppCloudApiProvider({
      accessToken: env.WHATSAPP_ACCESS_TOKEN,
      phoneNumberId: env.WHATSAPP_PHONE_NUMBER_ID,
      appSecret: env.WHATSAPP_APP_SECRET,
    });
    return cached;
  }

  if (!env.ALLOW_MOCK_PROVIDERS) {
    throw new Error("WhatsApp Cloud API is not configured and mock providers are disabled.");
  }

  cached = new MockWhatsAppProvider(env.WHATSAPP_APP_SECRET || MOCK_WHATSAPP_APP_SECRET);
  return cached;
}

export function setWhatsAppProviderForTest(provider: WhatsAppProvider | null): void {
  cached = provider;
}
