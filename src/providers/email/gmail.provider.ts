import { maskEmail } from "@/lib/crypto";
import { logger } from "@/lib/logger";
import type { EmailProvider, SendEmailInput, SendEmailResult } from "@/providers/email/interface";

export interface GmailApiConfig {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
  from: string;
  senderName?: string;
  timeoutMs?: number;
}

const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
const GMAIL_SEND_URL = "https://gmail.googleapis.com/gmail/v1/users/me/messages/send";
export const GMAIL_SEND_SCOPE = "https://www.googleapis.com/auth/gmail.send";

function encodeMimeWordUtf8(value: string): string {
  const sanitized = value.replace(/[\r\n]+/g, " ").trim();
  return `=?UTF-8?B?${Buffer.from(sanitized, "utf8").toString("base64")}?=`;
}

function sanitizeHeaderAddress(value: string): string {
  return value.replace(/[\r\n]+/g, "").trim();
}

/**
 * Builds an RFC 2822 multipart/alternative MIME message and base64url-encodes it
 * for the Gmail API `users.messages.send` endpoint.
 */
export function buildGmailRawMessage(params: {
  fromEmail: string;
  senderName: string;
  to: string;
  subject: string;
  text: string;
  html: string;
  dedupeKey?: string;
}): string {
  const boundary = `ns27_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  const safeFrom = sanitizeHeaderAddress(params.fromEmail);
  const safeTo = sanitizeHeaderAddress(params.to);

  const headers = [
    `From: ${encodeMimeWordUtf8(params.senderName)} <${safeFrom}>`,
    `To: ${safeTo}`,
    `Subject: ${encodeMimeWordUtf8(params.subject)}`,
    "MIME-Version: 1.0",
    ...(params.dedupeKey
      ? [`X-NS27-Dedupe-Key: ${sanitizeHeaderAddress(params.dedupeKey)}`]
      : []),
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
  ];

  const textBase64 = Buffer.from(params.text, "utf8").toString("base64");
  const htmlBase64 = Buffer.from(params.html, "utf8").toString("base64");

  const mime = [
    ...headers,
    "",
    `--${boundary}`,
    "Content-Type: text/plain; charset=UTF-8",
    "Content-Transfer-Encoding: base64",
    "",
    textBase64,
    "",
    `--${boundary}`,
    "Content-Type: text/html; charset=UTF-8",
    "Content-Transfer-Encoding: base64",
    "",
    htmlBase64,
    "",
    `--${boundary}--`,
    "",
  ].join("\r\n");

  return Buffer.from(mime, "utf8").toString("base64url");
}

/**
 * Official Gmail API v1 provider using OAuth 2.0 refresh tokens over HTTPS (port 443).
 * Never logs client secrets, refresh tokens, access tokens, OTPs, or email bodies.
 */
export class GmailApiEmailProvider implements EmailProvider {
  private readonly clientId: string;
  private readonly clientSecret: string;
  private readonly refreshToken: string;
  private readonly from: string;
  private readonly senderName: string;
  private readonly timeoutMs: number;

  private cachedAccessToken: string | null = null;
  private accessTokenExpiresAtMs = 0;

  constructor(config: GmailApiConfig) {
    if (!config.clientId.trim() || !config.clientSecret.trim() || !config.refreshToken.trim()) {
      throw new Error(
        "GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, and GMAIL_REFRESH_TOKEN are required for GmailApiEmailProvider.",
      );
    }
    this.clientId = config.clientId.trim();
    this.clientSecret = config.clientSecret.trim();
    this.refreshToken = config.refreshToken.trim();
    this.from = config.from;
    this.senderName = config.senderName ?? "NavaSrushti'27";
    this.timeoutMs = config.timeoutMs ?? 10_000;
  }

  private async getAccessToken(forceRefresh = false): Promise<string> {
    const now = Date.now();
    if (!forceRefresh && this.cachedAccessToken && now < this.accessTokenExpiresAtMs - 60_000) {
      return this.cachedAccessToken;
    }

    const res = await fetch(GOOGLE_TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: this.clientId,
        client_secret: this.clientSecret,
        refresh_token: this.refreshToken,
        grant_type: "refresh_token",
      }),
      signal: AbortSignal.timeout(this.timeoutMs),
      cache: "no-store",
    });

    if (!res.ok) {
      this.cachedAccessToken = null;
      this.accessTokenExpiresAtMs = 0;
      logger.error("Gmail OAuth access token refresh failed", { status: res.status });
      throw new Error(`Gmail OAuth token refresh failed with status ${res.status}.`);
    }

    const data = (await res.json()) as { access_token?: string; expires_in?: number };
    if (!data.access_token) {
      throw new Error("Gmail OAuth token response did not include an access_token.");
    }

    const expiresInSec = typeof data.expires_in === "number" ? data.expires_in : 3600;
    this.cachedAccessToken = data.access_token;
    this.accessTokenExpiresAtMs = now + expiresInSec * 1000;
    return data.access_token;
  }

  private async sendWithToken(raw: string, accessToken: string): Promise<Response> {
    return fetch(GMAIL_SEND_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ raw }),
      signal: AbortSignal.timeout(this.timeoutMs),
      cache: "no-store",
    });
  }

  async send(input: SendEmailInput): Promise<SendEmailResult> {
    const raw = buildGmailRawMessage({
      fromEmail: this.from,
      senderName: this.senderName,
      to: input.to,
      subject: input.subject,
      text: input.text,
      html: input.html,
      dedupeKey: input.dedupeKey,
    });

    let accessToken = await this.getAccessToken(false);
    let response = await this.sendWithToken(raw, accessToken);

    if (response.status === 401) {
      accessToken = await this.getAccessToken(true);
      response = await this.sendWithToken(raw, accessToken);
    }

    if (!response.ok) {
      logger.error("Gmail API send failed", {
        status: response.status,
        recipientMasked: maskEmail(input.to),
        dedupeKey: input.dedupeKey,
      });
      throw new Error(`Gmail API send failed with status ${response.status}.`);
    }

    const json = (await response.json().catch(() => ({}))) as { id?: string };
    const providerMessageId = json.id || `gmail_${Date.now()}`;

    logger.info("Gmail API email sent", {
      providerMessageId,
      recipientMasked: maskEmail(input.to),
      dedupeKey: input.dedupeKey,
    });

    return { providerMessageId, accepted: true };
  }
}
