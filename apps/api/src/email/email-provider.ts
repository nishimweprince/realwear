export const EMAIL_PROVIDER = Symbol('EMAIL_PROVIDER');

export interface EmailTag {
  name: string;
  value: string;
}

export interface SendEmailInput {
  from: string;
  replyTo?: string;
  to: string;
  subject: string;
  html: string;
  text: string;
  idempotencyKey: string;
  tags: EmailTag[];
}

export interface EmailProviderResult {
  messageId: string;
}

export interface EmailProvider {
  readonly name: 'fake' | 'resend';
  send(input: SendEmailInput): Promise<EmailProviderResult>;
}

export class EmailProviderError extends Error {
  constructor(readonly code: string) {
    super('Transactional email delivery failed');
  }
}
