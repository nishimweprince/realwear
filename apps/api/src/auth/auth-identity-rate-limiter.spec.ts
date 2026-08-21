import type { ThrottlerStorage } from '@nestjs/throttler';
import { ThrottlerException } from '@nestjs/throttler';
import { AuthIdentityRateLimiter } from './auth-identity-rate-limiter';
import type { AuthTokenService } from './auth-token.service';

describe('AuthIdentityRateLimiter', () => {
  it('normalizes and digests the tenant/email identity before storage', async () => {
    const increment = jest.fn().mockResolvedValue({ isBlocked: false });
    const digest = jest.fn().mockReturnValue('safe-digest');
    const storage = {
      increment,
    } as unknown as ThrottlerStorage;
    const tokens = {
      digest,
    } as unknown as AuthTokenService;
    const limiter = new AuthIdentityRateLimiter(storage, tokens);

    await limiter.consumePasswordRecovery(' ACME ', ' User@Example.COM ');

    expect(digest).toHaveBeenCalledWith('acme:user@example.com');
    expect(increment).toHaveBeenCalledWith(
      'auth:password-recovery:identity:safe-digest',
      60_000,
      5,
      60_000,
      'password-recovery-identity',
    );
  });

  it('rejects a blocked identity', async () => {
    const storage = {
      increment: jest.fn().mockResolvedValue({ isBlocked: true }),
    } as unknown as ThrottlerStorage;
    const tokens = { digest: jest.fn().mockReturnValue('digest') };
    const limiter = new AuthIdentityRateLimiter(
      storage,
      tokens as unknown as AuthTokenService,
    );

    await expect(
      limiter.consumePasswordRecovery('acme', 'user@example.com'),
    ).rejects.toBeInstanceOf(ThrottlerException);
  });
});
