import {
  BadRequestException,
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import * as argon2 from 'argon2';
import { randomUUID } from 'node:crypto';
import { DataSource, IsNull, Repository } from 'typeorm';
import { assertPasswordPolicy } from '../auth/password-policy';
import type { RequestMetadata } from '../auth/auth.service';
import { durationToMilliseconds } from '../auth/duration';
import {
  PlatformInvitation,
  PlatformMfaChallenge,
  PlatformMfaChallengePurpose,
  PlatformMfaRecoveryCode,
  PlatformRefreshSession,
  PlatformUser,
  PlatformUserStatus,
} from '../database/entities';
import type {
  AcceptPlatformInvitationDto,
  PlatformChangePasswordDto,
  PlatformLoginDto,
  PlatformMfaVerifyDto,
  PlatformResetMfaDto,
} from './dto/platform-auth.dto';
import { PlatformAuditService } from './platform-audit.service';
import type {
  AuthenticatedPlatformUser,
  PlatformAccessTokenPayload,
  PlatformRefreshTokenPayload,
} from './platform-auth.types';
import { PlatformMfaService } from './platform-mfa.service';
import { PlatformTokenService } from './platform-token.service';

@Injectable()
export class PlatformAuthService {
  constructor(
    @InjectRepository(PlatformUser)
    private readonly users: Repository<PlatformUser>,
    @InjectRepository(PlatformRefreshSession)
    private readonly sessions: Repository<PlatformRefreshSession>,
    @InjectRepository(PlatformMfaChallenge)
    private readonly challenges: Repository<PlatformMfaChallenge>,
    @InjectRepository(PlatformMfaRecoveryCode)
    private readonly recoveryCodes: Repository<PlatformMfaRecoveryCode>,
    @InjectRepository(PlatformInvitation)
    private readonly invitations: Repository<PlatformInvitation>,
    private readonly dataSource: DataSource,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly tokens: PlatformTokenService,
    private readonly mfa: PlatformMfaService,
    private readonly audit: PlatformAuditService,
  ) {}

  async login(input: PlatformLoginDto, metadata: RequestMetadata) {
    const user = await this.users
      .createQueryBuilder('user')
      .addSelect('user.passwordHash')
      .leftJoinAndSelect('user.roles', 'role')
      .leftJoinAndSelect('role.permissions', 'permission')
      .where('lower(user.email) = :email', {
        email: input.email.trim().toLowerCase(),
      })
      .andWhere('user.deletedAt IS NULL')
      .getOne();
    const eligible =
      user &&
      (user.status === PlatformUserStatus.Active ||
        (user.status === PlatformUserStatus.Invited &&
          user.invitationAcceptedAt));
    if (
      !eligible ||
      !user ||
      !(await argon2.verify(user.passwordHash, input.password))
    ) {
      await this.audit.record({
        action: 'platform.auth.login_failed',
        targetType: 'platformUser',
        ip: metadata.ip,
        userAgent: metadata.userAgent,
        context: { reason: 'invalid_credentials' },
      });
      throw new UnauthorizedException('Email or password is incorrect');
    }

    const issued = this.tokens.issue();
    const purpose = user.mfaEnrolledAt
      ? PlatformMfaChallengePurpose.Login
      : PlatformMfaChallengePurpose.Enroll;
    const expiresAt = new Date(
      Date.now() +
        this.config.get<number>('PLATFORM_MFA_CHALLENGE_TTL_SECONDS', 300) *
          1000,
    );
    await this.challenges.save(
      this.challenges.create({
        userId: user.id,
        tokenDigest: issued.digest,
        purpose,
        expiresAt,
        consumedAt: null,
        failedAttempts: 0,
        ip: metadata.ip ?? null,
        userAgent: metadata.userAgent?.slice(0, 500) ?? null,
      }),
    );
    await this.audit.record({
      platformUserId: user.id,
      action: 'platform.auth.password_verified',
      targetType: 'platformUser',
      targetId: user.id,
      ip: metadata.ip,
      userAgent: metadata.userAgent,
      context: { next: purpose },
    });
    return {
      challengeToken: issued.token,
      next: purpose === PlatformMfaChallengePurpose.Enroll ? 'enroll' : 'mfa',
      expiresAt,
    };
  }

  async startEnrollment(rawToken: string) {
    const challenge = await this.findChallenge(rawToken, true);
    if (challenge.purpose !== PlatformMfaChallengePurpose.Enroll) {
      throw new ConflictException('This challenge is not for MFA enrollment');
    }
    const user = await this.users
      .createQueryBuilder('user')
      .addSelect('user.mfaSecretEncrypted')
      .where('user.id = :id', { id: challenge.userId })
      .getOneOrFail();
    if (user.mfaEnrolledAt) {
      throw new ConflictException('MFA is already enrolled');
    }
    if (!user.mfaSecretEncrypted) {
      const enrollment = this.mfa.createEnrollment(user);
      user.mfaSecretEncrypted = enrollment.encryptedSecret;
      await this.users.save(user);
      return {
        setupKey: enrollment.setupKey,
        otpauthUri: enrollment.otpauthUri,
      };
    }
    return this.mfa.enrollmentDetails(user, user.mfaSecretEncrypted);
  }

  async verify(input: PlatformMfaVerifyDto, metadata: RequestMetadata) {
    const digest = this.tokens.digest(input.challengeToken);
    const result = await this.dataSource.transaction(async (manager) => {
      const challenge = await manager
        .getRepository(PlatformMfaChallenge)
        .createQueryBuilder('challenge')
        .setLock('pessimistic_write')
        .innerJoinAndSelect('challenge.user', 'user')
        .addSelect('user.mfaSecretEncrypted')
        .where('challenge.tokenDigest = :digest', { digest })
        .andWhere('challenge.deletedAt IS NULL')
        .getOne();
      if (
        !challenge ||
        challenge.consumedAt ||
        challenge.expiresAt.getTime() <= Date.now() ||
        challenge.failedAttempts >= 8
      ) {
        return { failure: 'MFA challenge is invalid or expired' } as const;
      }
      const user = challenge.user;
      if (!user.mfaSecretEncrypted) {
        return { failure: 'MFA enrollment has not been started' } as const;
      }

      let recoveryCodeId: string | null = null;
      try {
        if (input.recoveryCode) {
          if (challenge.purpose !== PlatformMfaChallengePurpose.Login) {
            throw new UnauthorizedException(
              'Recovery codes cannot confirm enrollment',
            );
          }
          const candidates = await manager
            .getRepository(PlatformMfaRecoveryCode)
            .createQueryBuilder('code')
            .setLock('pessimistic_write')
            .addSelect('code.codeHash')
            .where('code.userId = :userId', { userId: user.id })
            .andWhere('code.usedAt IS NULL')
            .andWhere('code.deletedAt IS NULL')
            .getMany();
          const matched = await this.matchRecoveryCode(
            candidates,
            input.recoveryCode,
          );
          if (!matched)
            throw new UnauthorizedException('Recovery code is invalid');
          matched.usedAt = new Date();
          await manager.getRepository(PlatformMfaRecoveryCode).save(matched);
          recoveryCodeId = matched.id;
        } else if (input.mfaCode) {
          user.lastTotpStep = this.mfa.verifyTotp(
            user,
            user.mfaSecretEncrypted,
            input.mfaCode,
          );
        } else {
          throw new UnauthorizedException(
            'Enter an authenticator or recovery code',
          );
        }
      } catch (error) {
        challenge.failedAttempts += 1;
        await manager.getRepository(PlatformMfaChallenge).save(challenge);
        return {
          failure:
            error instanceof Error ? error.message : 'MFA code is invalid',
        } as const;
      }

      let recoveryCodes: string[] | undefined;
      if (challenge.purpose === PlatformMfaChallengePurpose.Enroll) {
        if (user.mfaEnrolledAt) {
          return { failure: 'MFA is already enrolled' } as const;
        }
        const issued = await this.mfa.issueRecoveryCodes();
        recoveryCodes = issued.codes;
        await manager.getRepository(PlatformMfaRecoveryCode).save(
          issued.hashes.map((codeHash) =>
            manager.getRepository(PlatformMfaRecoveryCode).create({
              userId: user.id,
              codeHash,
              usedAt: null,
            }),
          ),
        );
        user.mfaEnrolledAt = new Date();
        user.status = PlatformUserStatus.Active;
      }
      user.lastLoginAt = new Date();
      await manager.getRepository(PlatformUser).save(user);
      challenge.consumedAt = new Date();
      await manager.getRepository(PlatformMfaChallenge).save(challenge);
      return { user, recoveryCodes, recoveryCodeId } as const;
    });

    if ('failure' in result) {
      await this.audit.record({
        action: 'platform.auth.mfa_failed',
        targetType: 'platformUser',
        ip: metadata.ip,
        userAgent: metadata.userAgent,
        context: { reason: 'invalid_or_expired' },
      });
      throw new UnauthorizedException(result.failure);
    }
    const sessionUser = await this.users.findOne({
      where: { id: result.user.id },
      relations: { roles: true },
    });
    if (!sessionUser) {
      throw new UnauthorizedException('Platform account is no longer active');
    }
    const platformUser = this.toAuthenticatedUser(sessionUser);
    const session = await this.issueTokens(
      platformUser,
      result.user.credentialVersion,
      metadata,
    );
    await this.audit.record({
      platformUserId: result.user.id,
      action: result.recoveryCodeId
        ? 'platform.auth.recovery_code_used'
        : 'platform.auth.login',
      targetType: 'platformUser',
      targetId: result.user.id,
      ip: metadata.ip,
      userAgent: metadata.userAgent,
    });
    return {
      ...session,
      user: platformUser,
      recoveryCodes: result.recoveryCodes,
    };
  }

  async refresh(rawToken: string | undefined, metadata: RequestMetadata) {
    if (!rawToken)
      throw new UnauthorizedException('Platform session is missing');
    let payload: PlatformRefreshTokenPayload;
    try {
      payload = await this.jwt.verifyAsync<PlatformRefreshTokenPayload>(
        rawToken,
        {
          secret: this.config.getOrThrow<string>('PLATFORM_JWT_REFRESH_SECRET'),
          audience: 'platform',
        },
      );
    } catch {
      throw new UnauthorizedException('Platform session is invalid or expired');
    }
    if (payload.type !== 'refresh' || payload.aud !== 'platform') {
      throw new UnauthorizedException('Platform session is invalid');
    }
    const session = await this.sessions
      .createQueryBuilder('session')
      .addSelect('session.tokenHash')
      .where('session.id = :id', { id: payload.sid })
      .andWhere('session.userId = :userId', { userId: payload.sub })
      .getOne();
    if (!session || !(await argon2.verify(session.tokenHash, rawToken))) {
      throw new UnauthorizedException('Platform session is invalid or used');
    }
    if (session.revokedAt) {
      await this.revokeFamily(session.familyId);
      throw new UnauthorizedException('Platform session is invalid or used');
    }
    const user = await this.users.findOne({
      where: { id: payload.sub, status: PlatformUserStatus.Active },
      relations: { roles: true },
    });
    if (
      !user ||
      !user.mfaEnrolledAt ||
      user.credentialVersion !== payload.credentialVersion ||
      payload.familyId !== session.familyId ||
      session.expiresAt.getTime() <= Date.now()
    ) {
      throw new UnauthorizedException('Platform account is no longer active');
    }
    const authenticated = this.toAuthenticatedUser(user);
    const tokens = await this.issueTokens(
      authenticated,
      user.credentialVersion,
      metadata,
      session.familyId,
    );
    const replacement = await this.jwt.verifyAsync<PlatformRefreshTokenPayload>(
      tokens.refreshToken,
      {
        secret: this.config.getOrThrow<string>('PLATFORM_JWT_REFRESH_SECRET'),
        audience: 'platform',
      },
    );
    const revoked = await this.sessions.update(
      { id: session.id, revokedAt: IsNull() },
      { revokedAt: new Date(), replacedById: replacement.sid },
    );
    if (revoked.affected !== 1) {
      await this.revokeFamily(session.familyId);
      throw new UnauthorizedException('Platform session was already used');
    }
    return { ...tokens, user: authenticated };
  }

  async logout(rawToken?: string) {
    if (!rawToken) return;
    try {
      const payload = await this.jwt.verifyAsync<PlatformRefreshTokenPayload>(
        rawToken,
        {
          secret: this.config.getOrThrow<string>('PLATFORM_JWT_REFRESH_SECRET'),
          audience: 'platform',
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

  async getSecurityOverview(actor: AuthenticatedPlatformUser) {
    const user = await this.users.findOneBy({
      id: actor.id,
      status: PlatformUserStatus.Active,
    });
    if (!user) {
      throw new UnauthorizedException('Platform account is no longer active');
    }
    return {
      mfa: {
        required: true,
        enrolledAt: user.mfaEnrolledAt,
        recoveryCodesRemaining: await this.recoveryCodes.countBy({
          userId: actor.id,
          usedAt: IsNull(),
        }),
      },
    };
  }

  async changePassword(
    actor: AuthenticatedPlatformUser,
    input: PlatformChangePasswordDto,
    metadata: RequestMetadata,
  ) {
    if (input.newPassword !== input.passwordConfirmation) {
      throw new ConflictException('Passwords do not match');
    }
    assertPasswordPolicy(input.newPassword);
    await this.dataSource.transaction(async (manager) => {
      const user = await manager
        .getRepository(PlatformUser)
        .createQueryBuilder('user')
        .setLock('pessimistic_write')
        .addSelect('user.passwordHash')
        .where('user.id = :id', { id: actor.id })
        .andWhere('user.status = :status', {
          status: PlatformUserStatus.Active,
        })
        .andWhere('user.deletedAt IS NULL')
        .getOne();
      if (
        !user ||
        !(await argon2.verify(user.passwordHash, input.currentPassword))
      ) {
        throw new UnauthorizedException('Current password is incorrect');
      }
      if (await argon2.verify(user.passwordHash, input.newPassword)) {
        throw new BadRequestException(
          'New password must be different from the current password',
        );
      }
      user.passwordHash = await argon2.hash(input.newPassword);
      user.credentialVersion += 1;
      await manager.getRepository(PlatformUser).save(user);
      await manager
        .getRepository(PlatformRefreshSession)
        .update(
          { userId: user.id, revokedAt: IsNull() },
          { revokedAt: new Date() },
        );
    });
    await this.audit.record({
      platformUserId: actor.id,
      action: 'platform.auth.password_changed',
      targetType: 'platformUser',
      targetId: actor.id,
      ip: metadata.ip,
      userAgent: metadata.userAgent,
    });
  }

  async resetMfa(
    actor: AuthenticatedPlatformUser,
    input: PlatformResetMfaDto,
    metadata: RequestMetadata,
  ) {
    if (Boolean(input.mfaCode) === Boolean(input.recoveryCode)) {
      throw new BadRequestException(
        'Enter one authenticator code or recovery code',
      );
    }
    const method = input.recoveryCode ? 'recovery' : 'totp';
    await this.dataSource.transaction(async (manager) => {
      const user = await manager
        .getRepository(PlatformUser)
        .createQueryBuilder('user')
        .setLock('pessimistic_write')
        .addSelect('user.passwordHash')
        .addSelect('user.mfaSecretEncrypted')
        .where('user.id = :id', { id: actor.id })
        .andWhere('user.status = :status', {
          status: PlatformUserStatus.Active,
        })
        .andWhere('user.deletedAt IS NULL')
        .getOne();
      if (
        !user ||
        !(await argon2.verify(user.passwordHash, input.currentPassword))
      ) {
        throw new UnauthorizedException('Current password is incorrect');
      }
      if (!user.mfaSecretEncrypted || !user.mfaEnrolledAt) {
        throw new ConflictException('MFA is not currently enrolled');
      }
      if (input.mfaCode) {
        user.lastTotpStep = this.mfa.verifyTotp(
          user,
          user.mfaSecretEncrypted,
          input.mfaCode,
        );
      } else {
        const candidates = await manager
          .getRepository(PlatformMfaRecoveryCode)
          .createQueryBuilder('code')
          .setLock('pessimistic_write')
          .addSelect('code.codeHash')
          .where('code.userId = :userId', { userId: actor.id })
          .andWhere('code.usedAt IS NULL')
          .andWhere('code.deletedAt IS NULL')
          .getMany();
        if (
          !input.recoveryCode ||
          !(await this.matchRecoveryCode(candidates, input.recoveryCode))
        ) {
          throw new UnauthorizedException('Recovery code is invalid');
        }
      }
      user.mfaSecretEncrypted = null;
      user.mfaEnrolledAt = null;
      user.lastTotpStep = null;
      user.credentialVersion += 1;
      await manager.getRepository(PlatformUser).save(user);
      await manager
        .getRepository(PlatformMfaRecoveryCode)
        .delete({ userId: actor.id });
      await manager
        .getRepository(PlatformRefreshSession)
        .update(
          { userId: actor.id, revokedAt: IsNull() },
          { revokedAt: new Date() },
        );
    });
    await this.audit.record({
      platformUserId: actor.id,
      action: 'platform.auth.mfa_reset',
      targetType: 'platformUser',
      targetId: actor.id,
      ip: metadata.ip,
      userAgent: metadata.userAgent,
      context: { verificationMethod: method },
    });
  }

  async listSessions(actor: AuthenticatedPlatformUser, rawToken?: string) {
    const currentId = await this.currentSessionId(rawToken);
    const sessions = await this.sessions.find({
      where: { userId: actor.id },
      order: { createdAt: 'DESC' },
      take: 100,
    });
    return sessions.map((session) => ({
      id: session.id,
      createdAt: session.createdAt,
      expiresAt: session.expiresAt,
      revokedAt: session.revokedAt,
      current: session.id === currentId && !session.revokedAt,
      ip: session.ip,
      userAgent: session.userAgent,
    }));
  }

  async revokeSession(
    actor: AuthenticatedPlatformUser,
    id: string,
    rawToken?: string,
  ) {
    const session = await this.sessions.findOne({
      where: { id, userId: actor.id },
    });
    if (!session) throw new ConflictException('Platform session was not found');
    if (!session.revokedAt) {
      session.revokedAt = new Date();
      await this.sessions.save(session);
    }
    await this.audit.record({
      platformUserId: actor.id,
      action: 'platform.auth.session_revoked',
      targetType: 'platformRefreshSession',
      targetId: session.id,
    });
    return {
      currentSessionRevoked:
        session.id === (await this.currentSessionId(rawToken)),
    };
  }

  async revokeAllSessions(actor: AuthenticatedPlatformUser) {
    await this.sessions.update(
      { userId: actor.id, revokedAt: IsNull() },
      { revokedAt: new Date() },
    );
    await this.audit.record({
      platformUserId: actor.id,
      action: 'platform.auth.sessions_revoked_all',
      targetType: 'platformUser',
      targetId: actor.id,
    });
  }

  async inspectInvitation(rawToken: string) {
    const invitation = await this.findInvitation(rawToken);
    if (!invitation) return { state: 'invalid' as const };
    if (invitation.acceptedAt) return { state: 'used' as const };
    if (invitation.revokedAt) return { state: 'revoked' as const };
    if (invitation.expiresAt.getTime() <= Date.now()) {
      return { state: 'expired' as const };
    }
    return {
      state: 'valid' as const,
      email: invitation.user.email,
      firstName: invitation.user.firstName,
      lastName: invitation.user.lastName,
      expiresAt: invitation.expiresAt,
    };
  }

  async acceptInvitation(input: AcceptPlatformInvitationDto) {
    if (input.newPassword !== input.passwordConfirmation) {
      throw new ConflictException('Passwords do not match');
    }
    assertPasswordPolicy(input.newPassword);
    const digest = this.tokens.digest(input.token);
    return this.dataSource.transaction(async (manager) => {
      const invitation = await manager
        .getRepository(PlatformInvitation)
        .createQueryBuilder('invitation')
        .setLock('pessimistic_write')
        .innerJoinAndSelect('invitation.user', 'user')
        .where('invitation.tokenDigest = :digest', { digest })
        .andWhere('invitation.deletedAt IS NULL')
        .getOne();
      if (
        !invitation ||
        invitation.acceptedAt ||
        invitation.revokedAt ||
        invitation.expiresAt.getTime() <= Date.now()
      ) {
        throw new ConflictException('Platform invitation is not valid');
      }
      invitation.acceptedAt = new Date();
      invitation.user.passwordHash = await argon2.hash(input.newPassword);
      invitation.user.invitationAcceptedAt = invitation.acceptedAt;
      invitation.user.credentialVersion += 1;
      await manager.getRepository(PlatformUser).save(invitation.user);
      await manager.getRepository(PlatformInvitation).save(invitation);
      return { state: 'accepted' as const, loginPath: '/platform/login' };
    });
  }

  private async issueTokens(
    user: AuthenticatedPlatformUser,
    credentialVersion: number,
    metadata: RequestMetadata,
    existingFamilyId?: string,
  ) {
    const refreshTtl = this.config.get<string>(
      'PLATFORM_JWT_REFRESH_TTL',
      '24h',
    );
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
    const accessPayload: PlatformAccessTokenPayload = {
      sub: user.id,
      type: 'access',
      aud: 'platform',
      credentialVersion,
    };
    const refreshPayload: PlatformRefreshTokenPayload = {
      sub: user.id,
      sid: session.id,
      familyId,
      type: 'refresh',
      aud: 'platform',
      credentialVersion,
    };
    const [accessToken, refreshToken] = await Promise.all([
      this.jwt.signAsync(accessPayload, {
        secret: this.config.getOrThrow<string>('PLATFORM_JWT_ACCESS_SECRET'),
        expiresIn: this.config.get<string>(
          'PLATFORM_JWT_ACCESS_TTL',
          '5m',
        ) as never,
      }),
      this.jwt.signAsync(refreshPayload, {
        secret: this.config.getOrThrow<string>('PLATFORM_JWT_REFRESH_SECRET'),
        expiresIn: refreshTtl as never,
      }),
    ]);
    session.tokenHash = await argon2.hash(refreshToken);
    await this.sessions.save(session);
    return { accessToken, refreshToken };
  }

  private async findChallenge(rawToken: string, requireEnrollment = false) {
    const challenge = await this.challenges.findOne({
      where: { tokenDigest: this.tokens.digest(rawToken) },
      relations: { user: true },
    });
    if (
      !challenge ||
      challenge.consumedAt ||
      challenge.expiresAt.getTime() <= Date.now() ||
      challenge.failedAttempts >= 8 ||
      (requireEnrollment &&
        challenge.purpose !== PlatformMfaChallengePurpose.Enroll)
    ) {
      throw new UnauthorizedException('MFA challenge is invalid or expired');
    }
    return challenge;
  }

  private findInvitation(rawToken: string) {
    return this.invitations.findOne({
      where: { tokenDigest: this.tokens.digest(rawToken) },
      relations: { user: true },
    });
  }

  private async matchRecoveryCode(
    candidates: PlatformMfaRecoveryCode[],
    code: string,
  ) {
    for (const candidate of candidates) {
      if (await this.mfa.verifyRecoveryCode(candidate.codeHash, code)) {
        return candidate;
      }
    }
    return null;
  }

  private toAuthenticatedUser(user: PlatformUser): AuthenticatedPlatformUser {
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

  private revokeFamily(familyId: string) {
    return this.sessions.update(
      { familyId, revokedAt: IsNull() },
      { revokedAt: new Date() },
    );
  }

  private async currentSessionId(rawToken?: string) {
    if (!rawToken) return null;
    try {
      const payload = await this.jwt.verifyAsync<PlatformRefreshTokenPayload>(
        rawToken,
        {
          secret: this.config.getOrThrow<string>('PLATFORM_JWT_REFRESH_SECRET'),
          audience: 'platform',
          ignoreExpiration: true,
        },
      );
      return payload.sid;
    } catch {
      return null;
    }
  }
}
