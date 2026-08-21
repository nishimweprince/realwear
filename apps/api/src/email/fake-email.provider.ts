import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type {
  EmailProvider,
  EmailProviderResult,
  SendEmailInput,
} from './email-provider';

@Injectable()
export class FakeEmailProvider implements EmailProvider {
  readonly name = 'fake' as const;
  readonly deliveries: (SendEmailInput & { messageId: string })[] = [];
  failWithCode: string | null = null;

  send(input: SendEmailInput): Promise<EmailProviderResult> {
    if (this.failWithCode) {
      const error = new Error('Fake email failure') as Error & {
        code?: string;
      };
      error.code = this.failWithCode;
      return Promise.reject(error);
    }
    const messageId = `fake_${randomUUID()}`;
    this.deliveries.push({ ...input, messageId });
    return Promise.resolve({ messageId });
  }

  clear() {
    this.deliveries.length = 0;
    this.failWithCode = null;
  }
}
