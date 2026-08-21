import { ConfigService } from '@nestjs/config';
import { EmailProviderError } from './email-provider';
import { ResendEmailProvider } from './resend-email.provider';

const mockSend = jest.fn();
jest.mock('resend', () => ({
  Resend: jest.fn().mockImplementation(() => ({
    emails: { send: mockSend },
  })),
}));

const input = {
  from: 'FIELDLINE <no-reply@example.test>',
  replyTo: 'support@example.test',
  to: 'person@example.test',
  subject: 'Reset password',
  html: '<h1>Reset password</h1>',
  text: 'Reset password',
  idempotencyKey: 'password-reset:attempt-id',
  tags: [{ name: 'message_type', value: 'password_reset' }],
};

describe('ResendEmailProvider', () => {
  beforeEach(() => mockSend.mockReset());

  it('forwards rendered alternatives and the exact safe idempotency key', async () => {
    mockSend.mockResolvedValue({
      data: { id: 'resend-message-id' },
      error: null,
    });
    const provider = new ResendEmailProvider(
      new ConfigService({ RESEND_API_KEY: 'test-resend-key' }),
    );
    await expect(provider.send(input)).resolves.toEqual({
      messageId: 'resend-message-id',
    });
    expect(mockSend).toHaveBeenCalledWith(
      expect.objectContaining({
        html: input.html,
        text: input.text,
        reply_to: input.replyTo,
      }),
      { idempotencyKey: input.idempotencyKey },
    );
  });

  it('normalizes provider details into a safe application error', async () => {
    mockSend.mockResolvedValue({
      data: null,
      error: { name: 'rate_limit_exceeded', message: 'provider payload' },
    });
    const provider = new ResendEmailProvider(
      new ConfigService({ RESEND_API_KEY: 'test-resend-key' }),
    );
    await expect(provider.send(input)).rejects.toEqual(
      new EmailProviderError('rate_limit_exceeded'),
    );
  });
});
