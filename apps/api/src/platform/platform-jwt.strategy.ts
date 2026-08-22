import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { Repository } from 'typeorm';
import { PlatformUser, PlatformUserStatus } from '../database/entities';
import type {
  AuthenticatedPlatformUser,
  PlatformAccessTokenPayload,
} from './platform-auth.types';

@Injectable()
export class PlatformJwtStrategy extends PassportStrategy(
  Strategy,
  'platform-jwt',
) {
  constructor(
    config: ConfigService,
    @InjectRepository(PlatformUser)
    private readonly users: Repository<PlatformUser>,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: config.getOrThrow<string>('PLATFORM_JWT_ACCESS_SECRET'),
      audience: 'platform',
    });
  }

  async validate(
    payload: PlatformAccessTokenPayload,
  ): Promise<AuthenticatedPlatformUser> {
    if (payload.type !== 'access' || payload.aud !== 'platform') {
      throw new UnauthorizedException('Invalid platform access token');
    }
    const user = await this.users.findOne({
      where: { id: payload.sub, status: PlatformUserStatus.Active },
      relations: { roles: true },
    });
    if (
      !user ||
      !user.mfaEnrolledAt ||
      user.credentialVersion !== payload.credentialVersion
    ) {
      throw new UnauthorizedException('Platform session is no longer active');
    }
    return {
      id: user.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      roles: user.roles.map((role) => role.name),
      permissions: [
        ...new Set(
          user.roles.flatMap((role) =>
            role.permissions.map((permission) => permission.key),
          ),
        ),
      ],
      principalType: 'platform',
    };
  }
}
