import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import * as argon2 from 'argon2';
import { DataSource, IsNull, Not, Repository } from 'typeorm';
import { AuditService } from '../audit/audit.service';
import {
  Organization,
  OrganizationStatus,
  PasswordResetToken,
  RefreshSession,
  User,
  UserInvitation,
  UserStatus,
} from '../database/entities';
import { EmailService } from '../email/email.service';
import { AuthTokenService } from './auth-token.service';
import type { AuthenticatedUser, RefreshTokenPayload } from './auth.types';
import type {
  AcceptInvitationDto,
  ChangePasswordDto,
  ForgotPasswordDto,
  ResetPasswordDto,
} from './dto/auth-management.dto';
import { assertPasswordPolicy } from './password-policy';
import type { RequestMetadata } from './auth.service';

type TokenState = 'valid' | 'invalid' | 'expired' | 'used' | 'revoked';

@Injectable()
export class AuthManagementService {
  constructor(
    @InjectRepository(UserInvitation)
    private readonly invitations: Repository<UserInvitation>,
    @InjectRepository(PasswordResetToken)
    private readonly resets: Repository<PasswordResetToken>,
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectRepository(Organization)
    private readonly organizations: Repository<Organization>,
    @InjectRepository(RefreshSession)
    private readonly sessions: Repository<RefreshSession>,
    private readonly dataSource: DataSource,
    private readonly tokens: AuthTokenService,
    private readonly email: EmailService,
    private readonly audit: AuditService,
    private readonly config: ConfigService,
    private readonly jwt: JwtService,
  ) {}

  async inspectInvitation(rawToken: string) {
    const invitation = await this.findInvitation(rawToken);
    const state = this.invitationState(invitation);
    if (!invitation || state !== 'valid') return { state };
    return {
      state,
      email: invitation.user.email,
      firstName: invitation.user.firstName,
      lastName: invitation.user.lastName,
      organizationName: invitation.organization.name,
      workspaceSlug: invitation.organization.slug,
      expiresAt: invitation.expiresAt,
    };
  }

  async acceptInvitation(input: AcceptInvitationDto) {
    this.assertMatchingPasswords(input.newPassword, input.passwordConfirmation);
    assertPasswordPolicy(input.newPassword);
    const passwordHash = await argon2.hash(input.newPassword);
    const digest = this.tokens.digest(input.token);
    const result = await this.dataSource.transaction(async (manager) => {
      const invitation = await manager
        .getRepository(UserInvitation)
        .createQueryBuilder('invitation')
        .setLock('pessimistic_write')
        .innerJoinAndSelect('invitation.user', 'user')
        .innerJoinAndSelect('invitation.organization', 'organization')
        .where('invitation.tokenDigest = :digest', { digest })
        .andWhere('invitation.deletedAt IS NULL')
        .getOne();
      const state = this.invitationState(invitation);
      if (!invitation || state !== 'valid') {
        throw new ConflictException(`Invitation is ${state}`);
      }
      const now = new Date();
      invitation.acceptedAt = now;
      invitation.user.passwordHash = passwordHash;
      invitation.user.status = UserStatus.Active;
      invitation.user.activatedAt = now;
      invitation.user.credentialVersion += 1;
      await manager.getRepository(User).save(invitation.user);
      await manager.getRepository(UserInvitation).save(invitation);
      await manager.getRepository(UserInvitation).update(
        {
          userId: invitation.userId,
          acceptedAt: IsNull(),
          revokedAt: IsNull(),
          id: Not(invitation.id),
        },
        { revokedAt: now },
      );
      return {
        user: invitation.user,
        invitation,
        organization: invitation.organization,
      };
    });
    await this.audit.record({
      organizationId: result.user.organizationId,
      actorUserId: result.user.id,
      action: 'user.invitation_accepted',
      targetType: 'user',
      targetId: result.user.id,
      context: { invitationId: result.invitation.id },
    });
    return {
      state: 'accepted' as const,
      workspaceSlug: result.organization.slug,
      loginPath: `/login?workspace=${encodeURIComponent(result.organization.slug)}`,
    };
  }

  async forgotPassword(input: ForgotPasswordDto, metadata: RequestMetadata) {
    const startedAt = Date.now();
    const organization = await this.organizations.findOne({
      where: {
        slug: input.organizationSlug.toLowerCase(),
        status: OrganizationStatus.Active,
      },
    });
    const user = organization
      ? await this.users.findOne({
          where: {
            organizationId: organization.id,
            email: input.email.toLowerCase().trim(),
            status: UserStatus.Active,
          },
        })
      : null;
    if (organization && user) {
      const issued = this.tokens.issue();
      const expiresAt = new Date(
        Date.now() +
          this.config.get<number>('PASSWORD_RESET_TTL_SECONDS', 1_800) * 1_000,
      );
      const reset = await this.dataSource.transaction(async (manager) => {
        await manager.getRepository(PasswordResetToken).update(
          {
            organizationId: organization.id,
            userId: user.id,
            consumedAt: IsNull(),
            revokedAt: IsNull(),
          },
          { revokedAt: new Date() },
        );
        return manager.getRepository(PasswordResetToken).save(
          manager.getRepository(PasswordResetToken).create({
            organizationId: organization.id,
            userId: user.id,
            tokenDigest: issued.digest,
            expiresAt,
            consumedAt: null,
            revokedAt: null,
            requestedIp: metadata.ip ?? null,
            requestedUserAgent: this.boundUserAgent(metadata.userAgent),
          }),
        );
      });
      const delivery = await this.email.sendPasswordReset({
        organizationId: organization.id,
        userId: user.id,
        recipient: user.email,
        firstName: user.firstName,
        organizationName: organization.name,
        workspaceSlug: organization.slug,
        token: issued.token,
        expiresAt,
        idempotencyKey: `password-reset:${reset.id}`,
      });
      await this.audit.record({
        organizationId: organization.id,
        actorUserId: null,
        action: 'auth.password_reset_requested',
        targetType: 'user',
        targetId: user.id,
        ip: metadata.ip,
        userAgent: metadata.userAgent,
        context: { deliveryStatus: delivery.status },
      });
    }
    await this.minimumDuration(startedAt, 120);
    return {
      message:
        'If the account is eligible, password reset instructions have been sent.',
    };
  }

  async inspectPasswordReset(rawToken: string) {
    const reset = await this.findReset(rawToken);
    const state = this.resetState(reset);
    if (!reset || state !== 'valid') return { state };
    return {
      state,
      email: reset.user.email,
      firstName: reset.user.firstName,
      organizationName: reset.organization.name,
      workspaceSlug: reset.organization.slug,
      expiresAt: reset.expiresAt,
    };
  }

  async resetPassword(input: ResetPasswordDto) {
    this.assertMatchingPasswords(input.newPassword, input.passwordConfirmation);
    assertPasswordPolicy(input.newPassword);
    const passwordHash = await argon2.hash(input.newPassword);
    const digest = this.tokens.digest(input.token);
    const result = await this.dataSource.transaction(async (manager) => {
      const reset = await manager
        .getRepository(PasswordResetToken)
        .createQueryBuilder('reset')
        .setLock('pessimistic_write')
        .innerJoinAndSelect('reset.user', 'user')
        .innerJoinAndSelect('reset.organization', 'organization')
        .where('reset.tokenDigest = :digest', { digest })
        .andWhere('reset.deletedAt IS NULL')
        .getOne();
      const state = this.resetState(reset);
      if (!reset || state !== 'valid') {
        throw new ConflictException(`Password reset is ${state}`);
      }
      const now = new Date();
      reset.consumedAt = now;
      reset.user.passwordHash = passwordHash;
      reset.user.credentialVersion += 1;
      await manager.getRepository(User).save(reset.user);
      await manager.getRepository(PasswordResetToken).save(reset);
      await manager.getRepository(PasswordResetToken).update(
        {
          userId: reset.userId,
          consumedAt: IsNull(),
          revokedAt: IsNull(),
          id: Not(reset.id),
        },
        { revokedAt: now },
      );
      await manager
        .getRepository(RefreshSession)
        .update(
          { userId: reset.userId, revokedAt: IsNull() },
          { revokedAt: now },
        );
      return { user: reset.user, organization: reset.organization, reset };
    });
    await this.audit.record({
      organizationId: result.user.organizationId,
      actorUserId: result.user.id,
      action: 'auth.password_reset_completed',
      targetType: 'user',
      targetId: result.user.id,
      context: { resetId: result.reset.id },
    });
    await this.sendPasswordChanged(result.user, result.organization);
    return {
      state: 'reset' as const,
      workspaceSlug: result.organization.slug,
      loginPath: `/login?workspace=${encodeURIComponent(result.organization.slug)}`,
    };
  }

  async changePassword(
    actor: AuthenticatedUser,
    input: ChangePasswordDto,
    metadata: RequestMetadata,
  ) {
    this.assertMatchingPasswords(input.newPassword, input.passwordConfirmation);
    assertPasswordPolicy(input.newPassword);
    const result = await this.dataSource.transaction(async (manager) => {
      const user = await manager
        .getRepository(User)
        .createQueryBuilder('user')
        .setLock('pessimistic_write')
        .addSelect('user.passwordHash')
        .innerJoinAndSelect('user.organization', 'organization')
        .where('user.id = :id', { id: actor.id })
        .andWhere('user.organizationId = :organizationId', {
          organizationId: actor.organizationId,
        })
        .andWhere('user.status = :status', { status: UserStatus.Active })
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
      await manager.getRepository(User).save(user);
      await manager
        .getRepository(RefreshSession)
        .update(
          { userId: user.id, revokedAt: IsNull() },
          { revokedAt: new Date() },
        );
      return { user, organization: user.organization };
    });
    await this.audit.record({
      organizationId: actor.organizationId,
      actorUserId: actor.id,
      action: 'auth.password_changed',
      targetType: 'user',
      targetId: actor.id,
      ip: metadata.ip,
      userAgent: metadata.userAgent,
    });
    await this.sendPasswordChanged(result.user, result.organization);
  }

  async listSessions(actor: AuthenticatedUser, rawRefreshToken?: string) {
    const currentSessionId = await this.currentSessionId(rawRefreshToken);
    const sessions = await this.sessions
      .createQueryBuilder('session')
      .where('session.userId = :userId', { userId: actor.id })
      .orderBy('CASE WHEN session.revokedAt IS NULL THEN 0 ELSE 1 END', 'ASC')
      .addOrderBy('session.createdAt', 'DESC')
      .getMany();
    return sessions.map((session) => ({
      id: session.id,
      createdAt: session.createdAt,
      expiresAt: session.expiresAt,
      revokedAt: session.revokedAt,
      current: session.id === currentSessionId && !session.revokedAt,
      ip: session.ip,
      userAgent: this.boundUserAgent(session.userAgent),
    }));
  }

  async revokeSession(
    actor: AuthenticatedUser,
    sessionId: string,
    rawRefreshToken?: string,
  ) {
    const session = await this.sessions.findOne({
      where: { id: sessionId, userId: actor.id },
    });
    if (!session) throw new NotFoundException('Session not found');
    if (!session.revokedAt) {
      session.revokedAt = new Date();
      await this.sessions.save(session);
    }
    const current =
      session.id === (await this.currentSessionId(rawRefreshToken));
    await this.audit.record({
      organizationId: actor.organizationId,
      actorUserId: actor.id,
      action: 'auth.session_revoked',
      targetType: 'refresh_session',
      targetId: session.id,
      context: { current },
    });
    return { currentSessionRevoked: current };
  }

  async revokeAllSessions(actor: AuthenticatedUser) {
    await this.dataSource.transaction(async (manager) => {
      const user = await manager.getRepository(User).findOneBy({
        id: actor.id,
        organizationId: actor.organizationId,
      });
      if (!user) throw new NotFoundException('User not found');
      user.credentialVersion += 1;
      await manager.getRepository(User).save(user);
      await manager
        .getRepository(RefreshSession)
        .update(
          { userId: user.id, revokedAt: IsNull() },
          { revokedAt: new Date() },
        );
    });
    await this.audit.record({
      organizationId: actor.organizationId,
      actorUserId: actor.id,
      action: 'auth.sessions_revoked_all',
      targetType: 'user',
      targetId: actor.id,
    });
  }

  private findInvitation(rawToken: string) {
    return this.invitations
      .createQueryBuilder('invitation')
      .leftJoinAndSelect('invitation.user', 'user')
      .leftJoinAndSelect('invitation.organization', 'organization')
      .where('invitation.tokenDigest = :digest', {
        digest: this.tokens.digest(rawToken),
      })
      .andWhere('invitation.deletedAt IS NULL')
      .getOne();
  }

  private findReset(rawToken: string) {
    return this.resets
      .createQueryBuilder('reset')
      .leftJoinAndSelect('reset.user', 'user')
      .leftJoinAndSelect('reset.organization', 'organization')
      .where('reset.tokenDigest = :digest', {
        digest: this.tokens.digest(rawToken),
      })
      .andWhere('reset.deletedAt IS NULL')
      .getOne();
  }

  private invitationState(invitation: UserInvitation | null): TokenState {
    if (!invitation) return 'invalid';
    if (invitation.acceptedAt) return 'used';
    if (invitation.revokedAt) return 'revoked';
    if (invitation.expiresAt.getTime() <= Date.now()) return 'expired';
    if (
      invitation.user.status !== UserStatus.Invited ||
      invitation.user.deletedAt ||
      invitation.organization.status !== OrganizationStatus.Active
    ) {
      return 'invalid';
    }
    return 'valid';
  }

  private resetState(reset: PasswordResetToken | null): TokenState {
    if (!reset) return 'invalid';
    if (reset.consumedAt) return 'used';
    if (reset.revokedAt) return 'revoked';
    if (reset.expiresAt.getTime() <= Date.now()) return 'expired';
    if (
      reset.user.status !== UserStatus.Active ||
      reset.user.deletedAt ||
      reset.organization.status !== OrganizationStatus.Active
    ) {
      return 'invalid';
    }
    return 'valid';
  }

  private assertMatchingPasswords(password: string, confirmation: string) {
    if (password !== confirmation) {
      throw new BadRequestException('Password confirmation does not match');
    }
  }

  private sendPasswordChanged(user: User, organization: Organization) {
    return this.email.sendPasswordChanged({
      organizationId: user.organizationId,
      userId: user.id,
      recipient: user.email,
      firstName: user.firstName,
      organizationName: organization.name,
      workspaceSlug: organization.slug,
      changedAt: new Date(),
      idempotencyKey: `password-changed:${user.id}:${user.credentialVersion}`,
    });
  }

  private async currentSessionId(rawToken?: string) {
    if (!rawToken) return null;
    try {
      const payload = await this.jwt.verifyAsync<RefreshTokenPayload>(
        rawToken,
        {
          secret: this.config.getOrThrow<string>('JWT_REFRESH_SECRET'),
          ignoreExpiration: true,
        },
      );
      return payload.type === 'refresh' ? payload.sid : null;
    } catch {
      return null;
    }
  }

  private boundUserAgent(value?: string | null) {
    return value ? value.slice(0, 500) : null;
  }

  private async minimumDuration(startedAt: number, durationMs: number) {
    const remaining = durationMs - (Date.now() - startedAt);
    if (remaining > 0) {
      await new Promise((resolve) => setTimeout(resolve, remaining));
    }
  }
}
