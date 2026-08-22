import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as argon2 from 'argon2';
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import * as OTPAuth from 'otpauth';
import type { PlatformUser } from '../database/entities';

@Injectable()
export class PlatformMfaService {
  private readonly key: Buffer;

  constructor(private readonly config: ConfigService) {
    this.key = Buffer.from(
      this.config.getOrThrow<string>('PLATFORM_MFA_ENCRYPTION_KEY'),
      'base64',
    );
  }

  createEnrollment(user: PlatformUser) {
    const secret = new OTPAuth.Secret({ size: 20 });
    const setupKey = secret.base32;
    return {
      encryptedSecret: this.encrypt(setupKey),
      setupKey,
      otpauthUri: this.totp(user, setupKey).toString(),
    };
  }

  enrollmentDetails(user: PlatformUser, encryptedSecret: string) {
    const setupKey = this.decrypt(encryptedSecret);
    return { setupKey, otpauthUri: this.totp(user, setupKey).toString() };
  }

  verifyTotp(user: PlatformUser, encryptedSecret: string, token: string) {
    const delta = this.totp(user, this.decrypt(encryptedSecret)).validate({
      token: token.replace(/\s/g, ''),
      window: 1,
    });
    if (delta === null) throw new UnauthorizedException('MFA code is invalid');
    const step = Math.floor(Date.now() / 30_000) + delta;
    if (user.lastTotpStep !== null && step <= Number(user.lastTotpStep)) {
      throw new UnauthorizedException('MFA code was already used');
    }
    return String(step);
  }

  async issueRecoveryCodes(count = 10) {
    const codes = Array.from({ length: count }, () => {
      const raw = randomBytes(6).toString('hex').toUpperCase();
      return `${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8)}`;
    });
    const hashes = await Promise.all(codes.map((code) => argon2.hash(code)));
    return { codes, hashes };
  }

  verifyRecoveryCode(hash: string, code: string) {
    return argon2.verify(hash, code.trim().toUpperCase());
  }

  private totp(user: PlatformUser, setupKey: string) {
    return new OTPAuth.TOTP({
      issuer: 'FIELDLINE Platform',
      label: user.email,
      algorithm: 'SHA1',
      digits: 6,
      period: 30,
      secret: OTPAuth.Secret.fromBase32(setupKey),
    });
  }

  private encrypt(value: string) {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.key, iv);
    const ciphertext = Buffer.concat([
      cipher.update(value, 'utf8'),
      cipher.final(),
    ]);
    return [
      'v1',
      iv.toString('base64url'),
      cipher.getAuthTag().toString('base64url'),
      ciphertext.toString('base64url'),
    ].join('.');
  }

  private decrypt(value: string) {
    const [version, iv, tag, ciphertext] = value.split('.');
    if (version !== 'v1' || !iv || !tag || !ciphertext) {
      throw new Error('Stored MFA secret is invalid');
    }
    const decipher = createDecipheriv(
      'aes-256-gcm',
      this.key,
      Buffer.from(iv, 'base64url'),
    );
    decipher.setAuthTag(Buffer.from(tag, 'base64url'));
    return Buffer.concat([
      decipher.update(Buffer.from(ciphertext, 'base64url')),
      decipher.final(),
    ]).toString('utf8');
  }
}
