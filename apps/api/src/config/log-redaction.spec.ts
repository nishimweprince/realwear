import { SENSITIVE_LOG_PATHS } from './log-redaction';

describe('sensitive log paths', () => {
  it('redacts auth secrets from headers, payloads, responses, and queries', () => {
    expect(SENSITIVE_LOG_PATHS).toEqual(
      expect.arrayContaining([
        'req.headers.authorization',
        'req.headers.cookie',
        'res.headers.set-cookie',
        'req.body.token',
        'req.body.newPassword',
        'req.body.passwordConfirmation',
        'res.body.accessToken',
        'req.query.token',
        'req.query.resetUrl',
        'emailHtml',
        'emailText',
      ]),
    );
  });
});
