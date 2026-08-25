import {
  ConflictException,
  Injectable,
  NotFoundException,
  HttpException,
  HttpStatus,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import * as argon2 from 'argon2';
import { randomBytes, randomInt } from 'node:crypto';
import { DataSource, IsNull, Not, Repository } from 'typeorm';
import { AuditService } from '../audit/audit.service';
import {
  Device,
  DeviceCredential,
  DeviceProvisioningCode,
  DeviceSession,
  OrganizationStatus,
} from '../database/entities';
import type { HardwareProfile } from '../database/entities';
import type {
  AuthenticatedDevice,
  DeviceAccessTokenPayload,
} from './device-auth.types';
import type {
  ClaimEnrollmentDto,
  HardwareProfileDto,
  IssueProvisioningCodeDto,
  PairDeviceDto,
} from './dto/device-auth.dto';
import { DeviceGatewayService } from './device-gateway.service';
import { resolveDeviceStatus } from '../devices/device-state-machine';

const DEFAULT_CAPABILITIES = ['call', 'zoom', 'torch', 'capture'];

/**
 * Maps the validated request shape onto the persisted snapshot: absent fields
 * become explicit nulls so the stored jsonb has a stable set of keys.
 */
function toHardwareProfile(
  input: HardwareProfileDto | undefined,
  capturedFrom: HardwareProfile['capturedFrom'],
): HardwareProfile | null {
  if (!input) return null;
  return {
    userAgent: input.userAgent ?? null,
    manufacturer: input.manufacturer ?? null,
    platform: input.platform ?? null,
    platformVersion: input.platformVersion ?? null,
    model: input.model ?? null,
    browserBrands: input.browserBrands ?? [],
    mobile: input.mobile ?? null,
    screen: input.screen ?? null,
    hardwareConcurrency: input.hardwareConcurrency ?? null,
    deviceMemoryGb: input.deviceMemoryGb ?? null,
    languages: input.languages ?? [],
    timeZone: input.timeZone ?? null,
    media: input.media ?? null,
    capturedFrom,
  };
}

@Injectable()
export class DeviceAuthService {
  private readonly pairingAttempts = new Map<string, number[]>();
  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(Device) private readonly devices: Repository<Device>,
    @InjectRepository(DeviceCredential)
    private readonly credentials: Repository<DeviceCredential>,
    @InjectRepository(DeviceProvisioningCode)
    private readonly codes: Repository<DeviceProvisioningCode>,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly audit: AuditService,
    private readonly gateway: DeviceGatewayService,
  ) {}

  async issueEnrollment(
    organizationId: string,
    deviceId: string,
    issuedByUserId: string,
    input: IssueProvisioningCodeDto,
  ) {
    const device = await this.devices.findOne({
      where: { id: deviceId, organizationId },
    });
    if (!device) throw new NotFoundException('Device not found');
    if (
      await this.credentials.exists({ where: { deviceId, organizationId } })
    ) {
      throw new ConflictException(
        'Unpair this device before issuing a new code',
      );
    }
    await this.codes.update(
      { deviceId, organizationId, consumedAt: IsNull(), revokedAt: IsNull() },
      { revokedAt: new Date() },
    );
    // One record backs all three presentations — spoken code, QR, and setup
    // link — so revoking or consuming any of them retires the others.
    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    const tokenSelector = randomBytes(12).toString('base64url');
    const tokenSecret = randomBytes(32).toString('base64url');
    const expiresAt = new Date(
      Date.now() +
        this.config.get<number>('DEVICE_PROVISIONING_CODE_TTL_SECONDS', 900) *
          1000,
    );
    const record = await this.codes.save(
      this.codes.create({
        organizationId,
        deviceId,
        issuedByUserId,
        codeHash: await argon2.hash(code),
        tokenSelector,
        tokenHash: await argon2.hash(tokenSecret),
        expiresAt,
        attemptCount: 0,
        attemptLimit: 5,
        consumedAt: null,
        revokedAt: null,
      }),
    );
    await this.audit.record({
      organizationId,
      actorUserId: issuedByUserId,
      action: 'device.provisioning.issued',
      targetType: 'device',
      targetId: deviceId,
      context: { expiresAt: expiresAt.toISOString() },
    });
    const token = `${tokenSelector}.${tokenSecret}`;
    return {
      id: record.id,
      code,
      token,
      setupUrl: `${this.config
        .getOrThrow<string>('WEB_ORIGIN')
        .replace(/\/+$/, '')}/device-setup?t=${token}`,
      expiresAt,
      capabilities: input.capabilities ?? DEFAULT_CAPABILITIES,
    };
  }

  async revokeCode(
    organizationId: string,
    deviceId: string,
    actorUserId: string,
  ) {
    const result = await this.codes.update(
      { deviceId, organizationId, consumedAt: IsNull(), revokedAt: IsNull() },
      { revokedAt: new Date() },
    );
    if (!result.affected)
      throw new NotFoundException('Active provisioning code not found');
    await this.audit.record({
      organizationId,
      actorUserId,
      action: 'device.provisioning.revoked',
      targetType: 'device',
      targetId: deviceId,
    });
  }

  async pair(input: PairDeviceDto) {
    const device = await this.devices
      .createQueryBuilder('device')
      .innerJoinAndSelect('device.organization', 'organization')
      .where('lower(organization.slug) = lower(:slug)', {
        slug: input.organizationSlug.trim(),
      })
      .andWhere('device.identifier = :identifier', {
        identifier: input.identifier.trim(),
      })
      .andWhere('device.deletedAt IS NULL')
      .getOne();
    if (!device || device.organization.status !== OrganizationStatus.Active) {
      throw new UnauthorizedException('Pairing details are invalid');
    }
    this.assertPairingRateLimit(`organization:${device.organizationId}`, 30);
    this.assertPairingRateLimit(`device:${device.id}`, 10);
    if (await this.credentials.exists({ where: { deviceId: device.id } })) {
      throw new ConflictException('Device is already paired');
    }
    const code = await this.codes
      .createQueryBuilder('code')
      .addSelect('code.codeHash')
      .where('code.deviceId = :deviceId', { deviceId: device.id })
      .andWhere('code.organizationId = :organizationId', {
        organizationId: device.organizationId,
      })
      .andWhere('code.consumedAt IS NULL')
      .andWhere('code.revokedAt IS NULL')
      .orderBy('code.createdAt', 'DESC')
      .getOne();
    if (!code || code.expiresAt <= new Date()) {
      throw new UnauthorizedException(
        'Provisioning code is expired or unavailable',
      );
    }
    if (code.attemptCount >= code.attemptLimit) {
      throw new HttpException(
        'Provisioning attempt limit reached',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    if (!(await argon2.verify(code.codeHash, input.code))) {
      code.attemptCount += 1;
      if (code.attemptCount >= code.attemptLimit) code.revokedAt = new Date();
      await this.codes.save(code);
      throw new UnauthorizedException('Provisioning code is incorrect');
    }

    const credential = randomBytes(32).toString('base64url');
    await this.dataSource.transaction(async (manager) => {
      code.consumedAt = new Date();
      await manager.getRepository(DeviceProvisioningCode).save(code);
      await manager.getRepository(DeviceCredential).save({
        organizationId: device.organizationId,
        deviceId: device.id,
        credentialHash: await argon2.hash(credential),
        capabilities: DEFAULT_CAPABILITIES,
        issuedAt: new Date(),
        rotatedAt: null,
        lastUsedAt: null,
      });
      const hardwareProfile = toHardwareProfile(
        input.hardwareProfile,
        'headset',
      );
      device.status = resolveDeviceStatus(true, false);
      device.appVersion = input.appVersion?.trim() ?? device.appVersion;
      device.hardwareProfile = hardwareProfile;
      device.hardwareProfileCapturedAt = hardwareProfile ? new Date() : null;
      await manager.getRepository(Device).save(device);
    });
    await this.audit.record({
      organizationId: device.organizationId,
      actorUserId: null,
      action: 'device.paired',
      targetType: 'device',
      targetId: device.id,
      context: {
        appVersion: input.appVersion ?? null,
        platform: input.hardwareProfile?.platform ?? null,
        model: input.hardwareProfile?.model ?? null,
      },
    });
    return {
      device: {
        id: device.id,
        label: device.label,
        organizationId: device.organizationId,
      },
      credential,
      ...(await this.issueAccessToken(device.id, device.organizationId)),
    };
  }

  /**
   * Resolves an enrollment token into the details the public setup page needs
   * to render. Deliberately returns nothing secret: the token itself is the
   * only credential involved at this stage.
   */
  async resolveInvitation(token: string) {
    const { record, device } = await this.verifyInvitationToken(token);
    const alreadyPaired = await this.credentials.exists({
      where: { deviceId: device.id },
    });
    return {
      organizationName: device.organization.name,
      deviceId: device.id,
      label: device.label,
      type: device.type,
      internalId: device.internalId,
      identifier: device.identifier,
      status: device.status,
      alreadyPaired,
      expiresAt: record.expiresAt,
      capabilities: DEFAULT_CAPABILITIES,
    };
  }

  /**
   * Burns the invitation and issues the device its long-lived credential,
   * recording whatever the endpoint was able to report about its own hardware.
   * The snapshot is descriptive only and never gates a later token exchange.
   */
  async claimInvitation(token: string, input: ClaimEnrollmentDto) {
    const { record, device } = await this.verifyInvitationToken(token);
    if (await this.credentials.exists({ where: { deviceId: device.id } })) {
      throw new ConflictException('Device is already paired');
    }
    const identifier = input.identifier?.trim();
    if (identifier && identifier !== device.identifier) {
      if (
        await this.devices.exists({
          where: {
            organizationId: device.organizationId,
            identifier,
            id: Not(device.id),
          },
        })
      ) {
        throw new ConflictException(
          'A device with this identifier already exists',
        );
      }
      device.identifier = identifier;
    }
    const label = input.label?.trim();
    if (label) device.label = label;

    const hardwareProfile = toHardwareProfile(input.hardwareProfile, 'browser');
    const credential = randomBytes(32).toString('base64url');
    await this.dataSource.transaction(async (manager) => {
      record.consumedAt = new Date();
      await manager.getRepository(DeviceProvisioningCode).save(record);
      await manager.getRepository(DeviceCredential).save({
        organizationId: device.organizationId,
        deviceId: device.id,
        credentialHash: await argon2.hash(credential),
        capabilities: DEFAULT_CAPABILITIES,
        issuedAt: new Date(),
        rotatedAt: null,
        lastUsedAt: null,
      });
      device.hardwareProfile = hardwareProfile;
      device.hardwareProfileCapturedAt = hardwareProfile ? new Date() : null;
      device.status = resolveDeviceStatus(true, false);
      device.appVersion = input.appVersion?.trim() ?? device.appVersion;
      await manager.getRepository(Device).save(device);
    });
    // Distinct from device.paired so the audit trail separates browser
    // enrollment from the headset's spoken-code pairing.
    await this.audit.record({
      organizationId: device.organizationId,
      actorUserId: null,
      action: 'device.enrolled',
      targetType: 'device',
      targetId: device.id,
      context: {
        internalId: device.internalId,
        platform: hardwareProfile?.platform ?? null,
        model: hardwareProfile?.model ?? null,
        appVersion: input.appVersion ?? null,
      },
    });
    return {
      device: {
        id: device.id,
        label: device.label,
        internalId: device.internalId,
        identifier: device.identifier,
        organizationId: device.organizationId,
      },
      credential,
      ...(await this.issueAccessToken(device.id, device.organizationId)),
    };
  }

  private async verifyInvitationToken(token: string) {
    const [selector, secret] = token.split('.');
    if (!selector || !secret) {
      throw new UnauthorizedException('Setup link is invalid');
    }
    const record = await this.codes
      .createQueryBuilder('code')
      .addSelect('code.tokenHash')
      .innerJoinAndSelect('code.device', 'device')
      .innerJoinAndSelect('device.organization', 'organization')
      .where('code.tokenSelector = :selector', { selector })
      .andWhere('code.consumedAt IS NULL')
      .andWhere('code.revokedAt IS NULL')
      .andWhere('device.deletedAt IS NULL')
      .getOne();
    if (
      !record?.tokenHash ||
      record.device.organization.status !== OrganizationStatus.Active
    ) {
      throw new UnauthorizedException('Setup link is invalid');
    }
    this.assertPairingRateLimit(`organization:${record.organizationId}`, 30);
    this.assertPairingRateLimit(`device:${record.deviceId}`, 10);
    if (record.expiresAt <= new Date()) {
      throw new UnauthorizedException('Setup link has expired');
    }
    if (record.attemptCount >= record.attemptLimit) {
      throw new HttpException(
        'Provisioning attempt limit reached',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    if (!(await argon2.verify(record.tokenHash, secret))) {
      record.attemptCount += 1;
      if (record.attemptCount >= record.attemptLimit)
        record.revokedAt = new Date();
      await this.codes.save(record);
      throw new UnauthorizedException('Setup link is invalid');
    }
    return { record, device: record.device };
  }

  async exchangeCredential(deviceId: string, credential: string) {
    const record = await this.credentials
      .createQueryBuilder('credential')
      .addSelect('credential.credentialHash')
      .innerJoinAndSelect('credential.device', 'device')
      .innerJoinAndSelect('device.organization', 'organization')
      .where('credential.deviceId = :deviceId', { deviceId })
      .andWhere('device.deletedAt IS NULL')
      .getOne();
    if (
      !record ||
      record.device.organization.status !== OrganizationStatus.Active ||
      !(await argon2.verify(record.credentialHash, credential))
    ) {
      throw new UnauthorizedException('Device credential is invalid');
    }
    record.lastUsedAt = new Date();
    await this.credentials.save(record);
    return this.issueAccessToken(record.deviceId, record.organizationId);
  }

  async rotate(device: AuthenticatedDevice) {
    const secret = randomBytes(32).toString('base64url');
    const record = await this.credentials.findOne({
      where: { deviceId: device.id },
    });
    if (!record)
      throw new UnauthorizedException('Device credential is unavailable');
    record.credentialHash = await argon2.hash(secret);
    record.rotatedAt = new Date();
    await this.credentials.save(record);
    await this.audit.record({
      organizationId: device.organizationId,
      actorUserId: null,
      action: 'device.credential.rotated',
      targetType: 'device',
      targetId: device.id,
    });
    return {
      credential: secret,
      ...(await this.issueAccessToken(device.id, device.organizationId)),
    };
  }

  async unpair(organizationId: string, deviceId: string, actorUserId: string) {
    const device = await this.devices.findOne({
      where: { id: deviceId, organizationId },
    });
    if (!device) throw new NotFoundException('Device not found');
    const hadCredential = await this.credentials.exists({
      where: { deviceId, organizationId },
    });
    await this.dataSource.transaction(async (manager) => {
      await manager
        .getRepository(DeviceCredential)
        .delete({ deviceId, organizationId });
      await manager
        .getRepository(DeviceSession)
        .update(
          { deviceId, organizationId, disconnectedAt: IsNull() },
          { disconnectedAt: new Date() },
        );
      device.status = resolveDeviceStatus(false, false);
      device.lastSeenAt = null;
      await manager.getRepository(Device).save(device);
    });
    this.gateway.disconnectDevice(deviceId, 'credential_revoked');
    if (hadCredential)
      await this.audit.record({
        organizationId,
        actorUserId,
        action: 'device.credential.revoked',
        targetType: 'device',
        targetId: deviceId,
      });
  }

  async verifyAccessToken(token: string) {
    let payload: DeviceAccessTokenPayload;
    try {
      payload = await this.jwt.verifyAsync<DeviceAccessTokenPayload>(token, {
        secret: this.config.getOrThrow<string>('DEVICE_JWT_SECRET'),
        audience: 'device',
      });
    } catch {
      throw new UnauthorizedException('Invalid device access token');
    }
    const match = /^device:([0-9a-f-]{36})$/i.exec(payload.sub);
    if (
      !match ||
      !(await this.credentials.exists({
        where: { deviceId: match[1], organizationId: payload.organizationId },
      }))
    ) {
      throw new UnauthorizedException('Device credential is no longer active');
    }
    const device = await this.devices.findOne({
      where: { id: match[1], organizationId: payload.organizationId },
    });
    if (!device) throw new UnauthorizedException('Device is unavailable');
    const record = await this.credentials.findOne({
      where: { deviceId: device.id },
    });
    return {
      id: device.id,
      organizationId: device.organizationId,
      contactId: device.contactId,
      label: device.label,
      capabilities: record?.capabilities ?? [],
      principalType: 'device' as const,
    };
  }

  private async issueAccessToken(deviceId: string, organizationId: string) {
    const ttl = this.config.get<number>('DEVICE_ACCESS_TTL_SECONDS', 900);
    const payload: DeviceAccessTokenPayload = {
      aud: 'device',
      sub: `device:${deviceId}`,
      organizationId,
      type: 'access',
    };
    return {
      accessToken: await this.jwt.signAsync(payload, {
        secret: this.config.getOrThrow<string>('DEVICE_JWT_SECRET'),
        expiresIn: ttl,
      }),
      expiresAt: new Date(Date.now() + ttl * 1000),
    };
  }

  private assertPairingRateLimit(key: string, limit: number) {
    const cutoff = Date.now() - 60_000;
    const attempts = (this.pairingAttempts.get(key) ?? []).filter(
      (attempt) => attempt > cutoff,
    );
    if (attempts.length >= limit) {
      throw new HttpException(
        'Pairing requests are temporarily rate limited',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    attempts.push(Date.now());
    this.pairingAttempts.set(key, attempts);
  }
}
