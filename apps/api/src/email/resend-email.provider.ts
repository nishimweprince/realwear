import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Resend } from 'resend';
import {
  EmailProviderError,
  type EmailProvider,
  type SendEmailInput,
} from './email-provider';

@Injectable()
export class ResendEmailProvider implements EmailProvider {
  readonly name = 'resend' as const;
  private readonly resend: Resend;

  constructor(config: ConfigService) {
    this.resend = new Resend(config.getOrThrow<string>('RESEND_API_KEY'));
  }

  async send(input: SendEmailInput) {
    const { data, error } = await this.resend.emails.send(
      {
        from: input.from,
        to: input.to,
        subject: input.subject,
        html: input.html,
        text: input.text,
        ...(input.replyTo ? { reply_to: input.replyTo } : {}),
        tags: input.tags,
      },
      { idempotencyKey: input.idempotencyKey },
    );
    if (error || !data?.id) {
      throw new EmailProviderError(error?.name ?? 'resend_unknown_error');
    }
    return { messageId: data.id };
  }
}
