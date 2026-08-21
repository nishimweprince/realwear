import { ConfigService } from '@nestjs/config';
import { AuthTokenService } from './auth-token.service';

describe('AuthTokenService', () => {
  const first = new AuthTokenService(
    new ConfigService({ AUTH_TOKEN_SECRET: 'a'.repeat(32) }),
  );

  it('issues 32-byte opaque tokens and deterministic keyed digests', () => {
    const issued = first.issue();
    expect(Buffer.from(issued.token, 'base64url')).toHaveLength(32);
    expect(issued.digest).toMatch(/^[a-f0-9]{64}$/);
    expect(first.digest(issued.token)).toBe(issued.digest);
    expect(issued.digest).not.toContain(issued.token);
  });

  it('separates digests across environments with different secrets', () => {
    const second = new AuthTokenService(
      new ConfigService({ AUTH_TOKEN_SECRET: 'b'.repeat(32) }),
    );
    expect(second.digest('same-token')).not.toBe(first.digest('same-token'));
  });
});
