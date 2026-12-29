import nodemailer, { type Transporter } from "nodemailer";
import { maskEmail } from "@/lib/crypto";
import { logger } from "@/lib/logger";
import type { EmailProvider, SendEmailInput, SendEmailResult } from "@/providers/email/interface";

export interface SmtpEmailConfig {
  host: string;
  port: number;
  secure: boolean;
  from: string;
  user?: string;
  pass?: string;
}

/**
 * Nodemailer SMTP email provider supporting both authenticated Gmail/SMTP
 * (app password) and unauthenticated local relays such as Mailpit.
 * Never logs message bodies, OTPs, or SMTP credentials.
 */
export class SmtpEmailProvider implements EmailProvider {
  private readonly transporter: Transporter;
  private readonly from: string;

  constructor(config: SmtpEmailConfig, transporter?: Transporter) {
    this.from = config.from;
    const hasUser = Boolean(config.user && config.user.trim().length > 0);
    const hasPass = Boolean(config.pass && config.pass.length > 0);

    if (hasUser !== hasPass) {
      throw new Error("Both SMTP_USER and SMTP_PASS must be set together for authenticated SMTP.");
    }

    this.transporter =
      transporter ??
      nodemailer.createTransport({
        host: config.host,
        port: config.port,
        secure: config.secure,
        ...(hasUser && hasPass
          ? {
              auth: {
                user: config.user!.trim(),
                pass: config.pass!,
              },
            }
          : {}),
      });
  }

  async send(input: SendEmailInput): Promise<SendEmailResult> {
    const info = await this.transporter.sendMail({
      from: this.from,
      to: input.to,
      subject: input.subject,
      html: input.html,
      text: input.text,
      ...(input.dedupeKey ? { headers: { "X-NS27-Dedupe-Key": input.dedupeKey } } : {}),
    });

    const providerMessageId = info.messageId || `smtp_${Date.now()}`;
    const accepted = Array.isArray(info.accepted) ? info.accepted.length > 0 : true;

    logger.info("SMTP email sent", {
      providerMessageId,
      recipientMasked: maskEmail(input.to),
      dedupeKey: input.dedupeKey,
      accepted,
    });

    return { providerMessageId, accepted };
  }
}
