export interface SendEmailInput {
  to: string;
  subject: string;
  html: string;
  text: string;
  dedupeKey?: string;
}

export interface SendEmailResult {
  providerMessageId: string;
  accepted: boolean;
}

export interface EmailProvider {
  send(input: SendEmailInput): Promise<SendEmailResult>;
}
