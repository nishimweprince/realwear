import { FakeEmailProvider } from './fake-email.provider';

const input = {
  from: 'FIELDLINE <no-reply@example.test>',
  to: 'person@example.test',
  subject: 'Account notice',
  html: '<h1>Account notice</h1>',
  text: 'Account notice',
  idempotencyKey: 'password-changed:fixed-attempt',
  tags: [{ name: 'message_type', value: 'password_changed' }],
};

describe('FakeEmailProvider', () => {
  it('captures the exact rendered provider boundary', async () => {
    const provider = new FakeEmailProvider();
    const result = await provider.send(input);
    expect(result.messageId).toMatch(/^fake_/);
    expect(provider.deliveries[0]).toEqual({
      ...input,
      messageId: result.messageId,
    });
  });

  it('offers deterministic failure injection and reset', async () => {
    const provider = new FakeEmailProvider();
    provider.failWithCode = 'provider_unavailable';
    await expect(provider.send(input)).rejects.toMatchObject({
      code: 'provider_unavailable',
    });
    provider.clear();
    expect(provider.failWithCode).toBeNull();
    expect(provider.deliveries).toHaveLength(0);
  });
});
