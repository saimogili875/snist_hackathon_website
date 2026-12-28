import { hmacSha256Hex, timingSafeEqualStrings } from "@/lib/crypto";
import { AppError } from "@/lib/errors";
import type {
  SendWhatsAppResult,
  SendWhatsAppTemplateInput,
  WhatsAppProvider,
} from "@/providers/whatsapp/interface";

/**
 * Official WhatsApp Business Platform (Cloud API) provider.
 * Template messages only — never uses unofficial automation libraries.
 */
export class WhatsAppCloudApiProvider implements WhatsAppProvider {
  private readonly accessToken: string;
  private readonly phoneNumberId: string;
  private readonly appSecret: string;

  constructor(config: { accessToken: string; phoneNumberId: string; appSecret: string }) {
    this.accessToken = config.accessToken;
    this.phoneNumberId = config.phoneNumberId;
    this.appSecret = config.appSecret;
  }

  async sendTemplate(input: SendWhatsAppTemplateInput): Promise<SendWhatsAppResult> {
    const res = await fetch(
      `https://graph.facebook.com/v21.0/${encodeURIComponent(this.phoneNumberId)}/messages`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${this.accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          messaging_product: "whatsapp",
          to: input.toE164.replace(/^\+/, ""),
          type: "template",
          template: {
            name: input.templateName,
            language: { code: input.languageCode },
            components: [
              {
                type: "body",
                parameters: input.bodyParameters.map((text) => ({ type: "text", text })),
              },
            ],
          },
        }),
        cache: "no-store",
      },
    );

    if (!res.ok) {
      throw new AppError(502, "WHATSAPP_SEND_FAILED", "WhatsApp Cloud API rejected the message.");
    }

    const data = (await res.json()) as { messages?: Array<{ id?: string }> };
    const messageId = data.messages?.[0]?.id;
    if (!messageId) {
      throw new AppError(502, "WHATSAPP_SEND_FAILED", "WhatsApp Cloud API did not return a message ID.");
    }

    return { providerMessageId: messageId, accepted: true };
  }

  verifyWebhookSignature(rawBody: string, signature: string): boolean {
    if (!signature || !this.appSecret) return false;
    const normalized = signature.trim().replace(/^sha256=/i, "");
    const expected = hmacSha256Hex(this.appSecret, rawBody);
    return timingSafeEqualStrings(expected, normalized);
  }
}
