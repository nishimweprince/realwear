import { Injectable } from '@nestjs/common';
import {
  InjectThrottlerStorage,
  ThrottlerException,
  type ThrottlerStorage,
} from '@nestjs/throttler';
import { PlatformTokenService } from './platform-token.service';

@Injectable()
export class PlatformAuthRateLimiter {
  constructor(
    @InjectThrottlerStorage() private readonly storage: ThrottlerStorage,
    private readonly tokens: PlatformTokenService,
  ) {}

  async consumePassword(email: string) {
    await this.consume(
      `platform:password:${this.tokens.digest(email.trim().toLowerCase())}`,
      'platform-password-identity',
      8,
    );
  }

  async consumeMfa(challengeToken: string) {
    await this.consume(
      `platform:mfa:${this.tokens.digest(challengeToken)}`,
      'platform-mfa-challenge',
      8,
    );
  }

  private async consume(key: string, name: string, limit: number) {
    const result = await this.storage.increment(
      key,
      60_000,
      limit,
      60_000,
      name,
    );
    if (result.isBlocked) throw new ThrottlerException();
  }
}
