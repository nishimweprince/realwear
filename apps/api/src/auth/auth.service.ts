import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import * as argon2 from 'argon2';
import { randomUUID } from 'node:crypto';
import { IsNull, Repository } from 'typeorm';
import { AuditService } from '../audit/audit.service';
import {
  Organization,
  OrganizationStatus,
  RefreshSession,
  User,
  UserStatus,
} from '../database/entities';
import type {
  AccessTokenPayload,
  AuthenticatedUser,
  RefreshTokenPayload,
} from './auth.types';
import { LoginDto } from './dto/login.dto';
import { durationToMilliseconds } from './duration';

export interface RequestMetadata {
  ip?: string;
  userAgent?: string;
}

@Injectable()
export class AuthService {
  constructor(
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectRepository(Organization)
    private readonly organizations: Repository<Organization>,
    @InjectRepository(RefreshSession)
    private readonly sessions: Repository<RefreshSession>,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly audit: AuditService,
  ) {}

  async login(input: LoginDto, metadata: RequestMetadata) {
    const organization = await this.organizations.findOne({
      where: {
        slug: input.organizationSlug.toLowerCase(),
      },
    });
    if (organization?.status === OrganizationStatus.Suspended) {
      throw new UnauthorizedException({
        error: 'organization_suspended',
        message: 'This organization is suspended',
      });
    }
    if (!organization) {
      throw new UnauthorizedException(
        'Email, password, or workspace is incorrect',
      );
    }

    const user = await this.users
      .createQueryBuilder('user')
      .addSelect('user.passwordHash')
      .leftJoinAndSelect('user.organization', 'organization')
      .leftJoinAndSelect('user.roles', 'role')
      .leftJoinAndSelect('role.permissions', 'permission')
      .where('user.organizationId = :organizationId', {
        organizationId: organization.id,
      })
      .andWhere('lower(user.email) = lower(:email)', {
        email: input.email.trim(),
      })
      .andWhere('user.status = :status', { status: UserStatus.Active })
      .andWhere('user.deletedAt IS NULL')
      .getOne();

    if (!user || !(await argon2.verify(user.passwordHash, input.password))) {
      throw new UnauthorizedException(
        'Email, password, or workspace is incorrect',
      );
    }

    user.lastLoginAt = new Date();
    await this.users.save(user);
    const sessionUser = this.toAuthenticatedUser(user);
    const tokens = await this.issueTokens(
      sessionUser,
      user.credentialVersion,
      metadata,
    );
    await this.audit.record({
      organizationId: user.organizationId,
      actorUserId: user.id,
      action: 'auth.login',
      targetType: 'user',
      targetId: user.id,
      ip: metadata.ip,
      userAgent: metadata.userAgent,
    });
    return { ...tokens, user: sessionUser };
  }

  async refresh(rawToken: string | undefined, metadata: RequestMetadata) {
    if (!rawToken) {
      throw new UnauthorizedException('Refresh session is missing');
    }

    let payload: RefreshTokenPayload;
    try {
      payload = await this.jwt.verifyAsync<RefreshTokenPayload>(rawToken, {
        secret: this.config.getOrThrow<string>('JWT_REFRESH_SECRET'),
      });
    } catch {
      throw new UnauthorizedException('Refresh session is invalid or expired');
    }
    if (payload.type !== 'refresh') {
      throw new UnauthorizedException('Refresh session is invalid');
    }

    const session = await this.sessions
      .createQueryBuilder('session')
      .addSelect('session.tokenHash')
      .where('session.id = :id', { id: payload.sid })
      .andWhere('session.userId = :userId', { userId: payload.sub })
      .getOne();
    if (!session || !(await argon2.verify(session.tokenHash, rawToken))) {
      throw new UnauthorizedException(
        'Refresh session is invalid or already used',
      );
    }
    if (session.revokedAt) {
      if (session.replacedById && session.familyId) {
        await this.revokeFamily(session.familyId);
        await this.audit.record({
          organizationId: payload.organizationId,
          actorUserId: payload.sub,
          action: 'auth.refresh_replay_detected',
          targetType: 'refresh_session',
          targetId: session.id,
          ip: metadata.ip,
          userAgent: metadata.userAgent,
          context: { familyId: session.familyId },
        });
      }
      throw new UnauthorizedException(
        'Refresh session is invalid or already used',
      );
    }
    if (session.expiresAt.getTime() <= Date.now()) {
      throw new UnauthorizedException('Refresh session is invalid or expired');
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
      payload.credentialVersion !== user.credentialVersion ||
      payload.familyId !== session.familyId
    ) {
      throw new UnauthorizedException('Account is no longer active');
    }

    const sessionUser = this.toAuthenticatedUser(user);
    const tokens = await this.issueTokens(
      sessionUser,
      user.credentialVersion,
      metadata,
      session.familyId,
    );
    const replacementPayload = await this.jwt.verifyAsync<RefreshTokenPayload>(
      tokens.refreshToken,
      { secret: this.config.getOrThrow<string>('JWT_REFRESH_SECRET') },
    );
    const revoked = await this.sessions.update(
      { id: session.id, revokedAt: IsNull() },
      { revokedAt: new Date(), replacedById: replacementPayload.sid },
    );
    if (revoked.affected !== 1) {
      await this.revokeFamily(session.familyId);
      await this.audit.record({
        organizationId: user.organizationId,
        actorUserId: user.id,
        action: 'auth.refresh_replay_detected',
        targetType: 'refresh_session',
        targetId: session.id,
        ip: metadata.ip,
        userAgent: metadata.userAgent,
        context: { familyId: session.familyId },
      });
      throw new UnauthorizedException('Refresh session was already used');
    }

    return { ...tokens, user: sessionUser };
  }

  async logout(rawToken: string | undefined) {
    if (!rawToken) {
      return;
    }
    try {
      const payload = await this.jwt.verifyAsync<RefreshTokenPayload>(
        rawToken,
        {
          secret: this.config.getOrThrow<string>('JWT_REFRESH_SECRET'),
          ignoreExpiration: true,
        },
      );
      await this.sessions.update(
        { id: payload.sid, userId: payload.sub, revokedAt: IsNull() },
        { revokedAt: new Date() },
      );
    } catch {
      return;
    }
  }

  private async issueTokens(
    user: AuthenticatedUser,
    credentialVersion: number,
    metadata: RequestMetadata,
    existingFamilyId?: string,
  ) {
    const refreshTtl = this.config.get<string>('JWT_REFRESH_TTL', '7d');
    const familyId = existingFamilyId ?? randomUUID();
    const session = await this.sessions.save(
      this.sessions.create({
        userId: user.id,
        familyId,
        tokenHash: 'pending',
        expiresAt: new Date(Date.now() + durationToMilliseconds(refreshTtl)),
        revokedAt: null,
        replacedById: null,
        ip: metadata.ip ?? null,
        userAgent: metadata.userAgent?.slice(0, 500) ?? null,
      }),
    );

    const accessPayload: AccessTokenPayload = {
      sub: user.id,
      organizationId: user.organizationId,
      type: 'access',
      aud: 'user',
      credentialVersion,
    };
    const refreshPayload: RefreshTokenPayload = {
      sub: user.id,
      organizationId: user.organizationId,
      sid: session.id,
      familyId,
      credentialVersion,
      type: 'refresh',
    };
    const [accessToken, refreshToken] = await Promise.all([
      this.jwt.signAsync(accessPayload, {
        secret: this.config.getOrThrow<string>('JWT_ACCESS_SECRET'),
        expiresIn: this.config.get<string>('JWT_ACCESS_TTL', '15m') as never,
      }),
      this.jwt.signAsync(refreshPayload, {
        secret: this.config.getOrThrow<string>('JWT_REFRESH_SECRET'),
        expiresIn: refreshTtl as never,
      }),
    ]);
    session.tokenHash = await argon2.hash(refreshToken);
    await this.sessions.save(session);
    return { accessToken, refreshToken };
  }

  private toAuthenticatedUser(user: User): AuthenticatedUser {
    return {
      id: user.id,
      organizationId: user.organizationId,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      organizationName: user.organization.name,
      organizationSlug: user.organization.slug,
      roles: user.roles.map((role) => role.name),
      permissions: [
        ...new Set(
          user.roles.flatMap((role) =>
            role.permissions.map((permission) => permission.key),
          ),
        ),
      ],
    };
  }

  private revokeFamily(familyId: string) {
    return this.sessions.update(
      { familyId, revokedAt: IsNull() },
      { revokedAt: new Date() },
    );
  }
}
