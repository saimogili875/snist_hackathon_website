export interface SendWhatsAppTemplateInput {
  toE164: string;
  templateName: string;
  languageCode: string;
  bodyParameters: string[];
  dedupeKey: string;
}

export interface SendWhatsAppResult {
  providerMessageId: string;
  accepted: boolean;
}

export interface WhatsAppProvider {
  sendTemplate(input: SendWhatsAppTemplateInput): Promise<SendWhatsAppResult>;
  verifyWebhookSignature(rawBody: string, signature: string): boolean;
}
