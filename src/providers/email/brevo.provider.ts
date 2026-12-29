import { maskEmail } from "@/lib/crypto";
import { logger } from "@/lib/logger";
import type { EmailProvider, SendEmailInput, SendEmailResult } from "@/providers/email/interface";

export interface BrevoEmailConfig {
  apiKey: string;
  from: string;
  senderName?: string;
  timeoutMs?: number;
}

const BREVO_SEND_URL = "https://api.brevo.com/v3/smtp/email";

/**
 * Brevo Transactional Email HTTPS API provider (port 443).
 * Works on platforms such as Render free tier that block outbound SMTP ports.
 * Never logs the API key, OTP codes, or email bodies.
 */
export class BrevoEmailProvider implements EmailProvider {
  private readonly apiKey: string;
  private readonly from: string;
  private readonly senderName: string;
  private readonly timeoutMs: number;

  constructor(config: BrevoEmailConfig) {
    if (!config.apiKey || config.apiKey.trim().length === 0) {
      throw new Error("BREVO_API_KEY is required for BrevoEmailProvider.");
    }
    this.apiKey = config.apiKey.trim();
    this.from = config.from;
    this.senderName = config.senderName ?? "NavaSrushti'27";
    this.timeoutMs = config.timeoutMs ?? 10_000;
  }

  async send(input: SendEmailInput): Promise<SendEmailResult> {
    const response = await fetch(BREVO_SEND_URL, {
      method: "POST",
      headers: {
        accept: "application/json",
        "content-type": "application/json",
        "api-key": this.apiKey,
      },
      body: JSON.stringify({
        sender: {
          email: this.from,
          name: this.senderName,
        },
        to: [{ email: input.to }],
        subject: input.subject,
        htmlContent: input.html,
        textContent: input.text,
        ...(input.dedupeKey ? { headers: { "X-NS27-Dedupe-Key": input.dedupeKey } } : {}),
      }),
      signal: AbortSignal.timeout(this.timeoutMs),
    });

    if (!response.ok) {
      logger.error("Brevo email request failed", {
        status: response.status,
        recipientMasked: maskEmail(input.to),
        dedupeKey: input.dedupeKey,
      });
      throw new Error(`Brevo email API failed with status ${response.status}.`);
    }

    const data = (await response.json().catch(() => ({}))) as { messageId?: string };
    const providerMessageId = data.messageId || `brevo_${Date.now()}`;

    logger.info("Brevo email sent", {
      providerMessageId,
      recipientMasked: maskEmail(input.to),
      dedupeKey: input.dedupeKey,
    });

    return { providerMessageId, accepted: true };
  }
}
