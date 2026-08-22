import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, randomBytes } from 'node:crypto';

@Injectable()
export class PlatformTokenService {
  constructor(private readonly config: ConfigService) {}

  issue() {
    const token = randomBytes(32).toString('base64url');
    return { token, digest: this.digest(token) };
  }

  digest(token: string) {
    return createHmac(
      'sha256',
      this.config.getOrThrow<string>('PLATFORM_AUTH_TOKEN_SECRET'),
    )
      .update(token)
      .digest('hex');
  }
}
