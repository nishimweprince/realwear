import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { toPlainText } from 'react-email';
import { renderToStaticMarkup } from 'react-dom/server';
import { Repository } from 'typeorm';
import {
  EmailDelivery,
  EmailDeliveryStatus,
  EmailDeliveryType,
} from '../database/entities';
import {
  EMAIL_PROVIDER,
  EmailProviderError,
  type EmailProvider,
} from './email-provider';
import PasswordChangedEmail from './templates/password-changed.email';
import PasswordResetEmail from './templates/password-reset.email';
import UserInvitationEmail from './templates/user-invitation.email';
import PlatformInvitationEmail from './templates/platform-invitation.email';

interface EmailIdentity {
  organizationId: string | null;
  userId: string | null;
  recipient: string;
  firstName: string;
  organizationName: string;
  workspaceSlug: string;
  idempotencyKey: string;
}

export interface InvitationEmailInput extends EmailIdentity {
  inviterName: string;
  roleNames: string[];
  token: string;
  expiresAt: Date;
}

export interface PasswordResetEmailInput extends EmailIdentity {
  token: string;
  expiresAt: Date;
}

export interface PasswordChangedEmailInput extends EmailIdentity {
  changedAt: Date;
}

export interface PlatformInvitationEmailInput {
  organizationId: null;
  userId: null;
  recipient: string;
  firstName: string;
  inviterName: string;
  token: string;
  expiresAt: Date;
  idempotencyKey: string;
}

@Injectable()
export class EmailService {
  constructor(
    @InjectRepository(EmailDelivery)
    private readonly deliveries: Repository<EmailDelivery>,
    @Inject(EMAIL_PROVIDER) private readonly provider: EmailProvider,
    private readonly config: ConfigService,
  ) {}

  async sendInvitation(input: InvitationEmailInput) {
    const acceptanceUrl = this.actionUrl('accept-invitation', input.token);
    return this.deliver({
      ...input,
      type: EmailDeliveryType.UserInvitation,
      subject: `Activate your ${input.organizationName} workspace account`,
      template: (
        <UserInvitationEmail
          firstName={input.firstName}
          inviterName={input.inviterName}
          organizationName={input.organizationName}
          workspaceSlug={input.workspaceSlug}
          roleNames={input.roleNames}
          acceptanceUrl={acceptanceUrl}
          expiresAt={this.formatDate(input.expiresAt)}
          supportEmail={this.config.get<string>('EMAIL_REPLY_TO')}
        />
      ),
    });
  }

  async sendPasswordReset(input: PasswordResetEmailInput) {
    const resetUrl = this.actionUrl('reset-password', input.token);
    return this.deliver({
      ...input,
      type: EmailDeliveryType.PasswordReset,
      subject: `Reset your ${input.organizationName} password`,
      template: (
        <PasswordResetEmail
          firstName={input.firstName}
          organizationName={input.organizationName}
          workspaceSlug={input.workspaceSlug}
          resetUrl={resetUrl}
          expiresAt={this.formatDate(input.expiresAt)}
        />
      ),
    });
  }

  async sendPasswordChanged(input: PasswordChangedEmailInput) {
    return this.deliver({
      ...input,
      type: EmailDeliveryType.PasswordChanged,
      subject: `Your ${input.organizationName} password was changed`,
      template: (
        <PasswordChangedEmail
          firstName={input.firstName}
          organizationName={input.organizationName}
          workspaceSlug={input.workspaceSlug}
          changedAt={this.formatDate(input.changedAt)}
        />
      ),
    });
  }

  async sendPlatformInvitation(input: PlatformInvitationEmailInput) {
    const acceptanceUrl = this.actionUrl(
      'platform/accept-invitation',
      input.token,
    );
    return this.deliver({
      ...input,
      organizationName: 'FIELDLINE Platform',
      workspaceSlug: 'platform',
      type: EmailDeliveryType.PlatformInvitation,
      subject: 'Activate your FIELDLINE platform account',
      template: (
        <PlatformInvitationEmail
          firstName={input.firstName}
          inviterName={input.inviterName}
          acceptanceUrl={acceptanceUrl}
          expiresAt={this.formatDate(input.expiresAt)}
        />
      ),
    });
  }

  private async deliver(
    input: EmailIdentity & {
      type: EmailDeliveryType;
      subject: string;
      template: React.ReactNode;
    },
  ) {
    const delivery = await this.deliveries.save(
      this.deliveries.create({
        organizationId: input.organizationId,
        userId: input.userId,
        type: input.type,
        recipient: input.recipient,
        provider: this.provider.name,
        providerMessageId: null,
        status: EmailDeliveryStatus.Pending,
        idempotencyKey: input.idempotencyKey,
        attemptCount: 1,
        sentAt: null,
        errorCode: null,
      }),
    );
    const html = `<!doctype html>${renderToStaticMarkup(input.template)}`;
    const text = toPlainText(html);
    try {
      const result = await this.provider.send({
        from: this.config.getOrThrow<string>('EMAIL_FROM'),
        ...(this.config.get<string>('EMAIL_REPLY_TO')
          ? { replyTo: this.config.get<string>('EMAIL_REPLY_TO') }
          : {}),
        to: input.recipient,
        subject: input.subject,
        html,
        text,
        idempotencyKey: input.idempotencyKey,
        tags: [
          { name: 'message_type', value: input.type },
          ...(input.organizationId
            ? [{ name: 'organization_id', value: input.organizationId }]
            : []),
        ],
      });
      delivery.providerMessageId = result.messageId;
      delivery.status = EmailDeliveryStatus.Sent;
      delivery.sentAt = new Date();
      return await this.deliveries.save(delivery);
    } catch (error) {
      delivery.status = EmailDeliveryStatus.Failed;
      delivery.errorCode = this.safeErrorCode(error);
      return this.deliveries.save(delivery);
    }
  }

  private actionUrl(path: string, token: string) {
    const base = this.config
      .getOrThrow<string>('APP_PUBLIC_URL')
      .replace(/\/$/, '');
    return `${base}/${path}#token=${encodeURIComponent(token)}`;
  }

  private formatDate(value: Date) {
    return new Intl.DateTimeFormat('en', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      timeZone: 'UTC',
      timeZoneName: 'short',
    }).format(value);
  }

  private safeErrorCode(error: unknown) {
    const value =
      error instanceof EmailProviderError
        ? error.code
        : error && typeof error === 'object' && 'code' in error
          ? String(error.code)
          : 'provider_error';
    const normalized = value.toLowerCase().replace(/[^a-z0-9_-]/g, '_');
    return normalized.slice(0, 120) || 'provider_error';
  }
}
