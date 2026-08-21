import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { PassportStrategy } from '@nestjs/passport';
import { Repository } from 'typeorm';
import { OrganizationStatus, User, UserStatus } from '../database/entities';
import type { AccessTokenPayload, AuthenticatedUser } from './auth.types';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    config: ConfigService,
    @InjectRepository(User) private readonly users: Repository<User>,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: config.getOrThrow<string>('JWT_ACCESS_SECRET'),
      audience: 'user',
    });
  }

  async validate(payload: AccessTokenPayload): Promise<AuthenticatedUser> {
    if (payload.type !== 'access' || payload.aud !== 'user') {
      throw new UnauthorizedException('Invalid access token');
    }

    const user = await this.users.findOne({
      where: {
        id: payload.sub,
        organizationId: payload.organizationId,
        status: UserStatus.Active,
      },
      relations: { organization: true, roles: true },
    });
    if (
      !user ||
      user.organization.status !== OrganizationStatus.Active ||
      user.credentialVersion !== payload.credentialVersion
    ) {
      throw new UnauthorizedException('Session is no longer active');
    }

    const permissions = new Set(
      user.roles.flatMap((role) =>
        role.permissions.map((permission) => permission.key),
      ),
    );

    return {
      id: user.id,
      organizationId: user.organizationId,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      organizationName: user.organization.name,
      organizationSlug: user.organization.slug,
      roles: user.roles.map((role) => role.name),
      permissions: [...permissions],
    };
  }
}
