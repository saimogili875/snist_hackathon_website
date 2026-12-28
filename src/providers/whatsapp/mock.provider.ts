import crypto from "node:crypto";
import { hmacSha256Hex, maskPhone, timingSafeEqualStrings } from "@/lib/crypto";
import { logger } from "@/lib/logger";
import type {
  SendWhatsAppResult,
  SendWhatsAppTemplateInput,
  WhatsAppProvider,
} from "@/providers/whatsapp/interface";

export const MOCK_WHATSAPP_APP_SECRET = "mock_whatsapp_app_secret_dev_only";

export interface MockWhatsAppRecord extends SendWhatsAppTemplateInput {
  providerMessageId: string;
  sentAt: Date;
}

const outbox: MockWhatsAppRecord[] = [];

export class MockWhatsAppProvider implements WhatsAppProvider {
  private readonly appSecret: string;

  constructor(appSecret = MOCK_WHATSAPP_APP_SECRET) {
    this.appSecret = appSecret;
  }

  async sendTemplate(input: SendWhatsAppTemplateInput): Promise<SendWhatsAppResult> {
    const providerMessageId = `wamid.mock_${crypto.randomUUID()}`;
    outbox.push({ ...input, providerMessageId, sentAt: new Date() });
    if (outbox.length > 200) outbox.shift();

    logger.info("Mock WhatsApp template queued", {
      providerMessageId,
      recipientMasked: maskPhone(input.toE164),
      templateName: input.templateName,
      dedupeKey: input.dedupeKey,
    });

    return { providerMessageId, accepted: true };
  }

  signWebhookBody(rawBody: string): string {
    return `sha256=${hmacSha256Hex(this.appSecret, rawBody)}`;
  }

  verifyWebhookSignature(rawBody: string, signature: string): boolean {
    if (!signature) return false;
    const normalized = signature.trim().replace(/^sha256=/i, "");
    const expected = hmacSha256Hex(this.appSecret, rawBody);
    return timingSafeEqualStrings(expected, normalized);
  }
}

export function getMockWhatsAppOutbox(): readonly MockWhatsAppRecord[] {
  return outbox;
}

export function clearMockWhatsAppOutbox(): void {
  outbox.length = 0;
}
