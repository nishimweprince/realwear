import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { IsNull, Repository } from 'typeorm';
import {
  Device,
  DeviceCredential,
  OrganizationStatus,
} from '../database/entities';
import type {
  AuthenticatedDevice,
  DeviceAccessTokenPayload,
} from './device-auth.types';

@Injectable()
export class DeviceJwtStrategy extends PassportStrategy(
  Strategy,
  'device-jwt',
) {
  constructor(
    config: ConfigService,
    @InjectRepository(Device) private readonly devices: Repository<Device>,
    @InjectRepository(DeviceCredential)
    private readonly credentials: Repository<DeviceCredential>,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: config.getOrThrow<string>('DEVICE_JWT_SECRET'),
      audience: 'device',
    });
  }

  async validate(
    payload: DeviceAccessTokenPayload,
  ): Promise<AuthenticatedDevice> {
    const match = /^device:([0-9a-f-]{36})$/i.exec(payload.sub);
    if (payload.type !== 'access' || payload.aud !== 'device' || !match) {
      throw new UnauthorizedException('Invalid device access token');
    }
    const device = await this.devices.findOne({
      where: {
        id: match[1],
        organizationId: payload.organizationId,
        deletedAt: IsNull(),
      },
      relations: { organization: true },
    });
    const credential = device
      ? await this.credentials.findOne({
          where: { deviceId: device.id, organizationId: device.organizationId },
        })
      : null;
    if (
      !device ||
      !credential ||
      device.organization.status !== OrganizationStatus.Active
    ) {
      throw new UnauthorizedException('Device credential is no longer active');
    }
    return {
      id: device.id,
      organizationId: device.organizationId,
      contactId: device.contactId,
      label: device.label,
      capabilities: credential.capabilities,
      principalType: 'device',
    };
  }
}
