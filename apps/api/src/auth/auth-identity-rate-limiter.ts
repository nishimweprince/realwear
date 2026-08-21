import { Injectable } from '@nestjs/common';
import {
  InjectThrottlerStorage,
  ThrottlerException,
  type ThrottlerStorage,
} from '@nestjs/throttler';
import { AuthTokenService } from './auth-token.service';

@Injectable()
export class AuthIdentityRateLimiter {
  private static readonly windowMs = 60_000;
  private static readonly limit = 5;

  constructor(
    @InjectThrottlerStorage()
    private readonly storage: ThrottlerStorage,
    private readonly tokens: AuthTokenService,
  ) {}

  async consumePasswordRecovery(organizationSlug: string, email: string) {
    const normalizedIdentity = `${organizationSlug.trim().toLowerCase()}:${email.trim().toLowerCase()}`;
    const key = `auth:password-recovery:identity:${this.tokens.digest(normalizedIdentity)}`;
    const result = await this.storage.increment(
      key,
      AuthIdentityRateLimiter.windowMs,
      AuthIdentityRateLimiter.limit,
      AuthIdentityRateLimiter.windowMs,
      'password-recovery-identity',
    );
    if (result.isBlocked) throw new ThrottlerException();
  }
}
