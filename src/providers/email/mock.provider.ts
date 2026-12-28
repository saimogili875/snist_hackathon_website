import crypto from "node:crypto";
import type { EmailProvider, SendEmailInput, SendEmailResult } from "@/providers/email/interface";
import { maskEmail } from "@/lib/crypto";
import { logger } from "@/lib/logger";

export interface MockEmailRecord {
  id: string;
  to: string;
  subject: string;
  html: string;
  text: string;
  dedupeKey?: string;
  sentAt: Date;
}

const outbox: MockEmailRecord[] = [];

/**
 * Deterministic in-memory mock email provider for development & automated tests.
 * Never logs message bodies or OTP codes.
 */
export class MockEmailProvider implements EmailProvider {
  async send(input: SendEmailInput): Promise<SendEmailResult> {
    const id = `mock_email_${crypto.randomUUID()}`;
    outbox.push({
      id,
      to: input.to,
      subject: input.subject,
      html: input.html,
      text: input.text,
      dedupeKey: input.dedupeKey,
      sentAt: new Date(),
    });
    // Cap memory growth in long-running dev sessions
    if (outbox.length > 200) outbox.shift();

    logger.info("Mock email queued", {
      providerMessageId: id,
      recipientMasked: maskEmail(input.to),
      dedupeKey: input.dedupeKey,
    });

    return { providerMessageId: id, accepted: true };
  }
}

export function getMockEmailOutbox(): readonly MockEmailRecord[] {
  return outbox;
}

export function clearMockEmailOutbox(): void {
  outbox.length = 0;
}
