import {
  ConflictException,
  HttpException,
  UnauthorizedException,
} from '@nestjs/common';
import * as argon2 from 'argon2';
import {
  Device,
  DeviceCredential,
  DeviceProvisioningCode,
  DeviceSession,
  DeviceStatus,
  OrganizationStatus,
} from '../database/entities';
import { DeviceAuthService } from './device-auth.service';

jest.mock('argon2', () => ({
  hash: jest.fn((value: string) => Promise.resolve(`hash:${value}`)),
  verify: jest.fn(),
}));

function queryBuilder(result: unknown) {
  const builder = {
    innerJoinAndSelect: jest.fn(),
    addSelect: jest.fn(),
    where: jest.fn(),
    andWhere: jest.fn(),
    orderBy: jest.fn(),
    getOne: jest.fn().mockResolvedValue(result),
  };
  for (const method of [
    builder.innerJoinAndSelect,
    builder.addSelect,
    builder.where,
    builder.andWhere,
    builder.orderBy,
  ]) {
    method.mockReturnValue(builder);
  }
  return builder;
}

describe('DeviceAuthService', () => {
  const organization = {
    id: 'organization-1',
    name: 'Northstar',
    slug: 'northstar',
    status: OrganizationStatus.Active,
  };
  const baseDevice = {
    id: '33333333-3333-4333-8333-333333333333',
    organizationId: organization.id,
    organization,
    contactId: 'contact-1',
    label: 'Navigator',
    identifier: 'RW-001',
    internalId: 'NORTHS-0001',
    status: DeviceStatus.Unprovisioned,
    appVersion: null,
    hardwareProfile: null,
    hardwareProfileCapturedAt: null,
    lastSeenAt: null,
  };

  let device: typeof baseDevice;
  let devices: Record<string, jest.Mock>;
  let credentials: Record<string, jest.Mock>;
  let codes: Record<string, jest.Mock>;
  let sessions: Record<string, jest.Mock>;
  let manager: { getRepository: jest.Mock };
  let dataSource: { transaction: jest.Mock };
  let jwt: { signAsync: jest.Mock; verifyAsync: jest.Mock };
  let audit: { record: jest.Mock };
  let gateway: { disconnectDevice: jest.Mock };
  let service: DeviceAuthService;

  const provisioningCode = (overrides: Record<string, unknown> = {}) => ({
    id: 'code-1',
    deviceId: baseDevice.id,
    organizationId: organization.id,
    device,
    codeHash: 'code-hash',
    tokenHash: 'token-hash',
    expiresAt: new Date(Date.now() + 60_000),
    attemptCount: 0,
    attemptLimit: 5,
    consumedAt: null,
    revokedAt: null,
    ...overrides,
  });

  beforeEach(() => {
    jest.clearAllMocks();
    device = { ...baseDevice };
    devices = {
      createQueryBuilder: jest.fn(() => queryBuilder(device)),
      exists: jest.fn().mockResolvedValue(false),
      findOne: jest.fn().mockResolvedValue(device),
      save: jest.fn((value: unknown) => Promise.resolve(value)),
    };
    credentials = {
      createQueryBuilder: jest.fn(),
      exists: jest.fn().mockResolvedValue(false),
      findOne: jest.fn(),
      save: jest.fn((value: unknown) => Promise.resolve(value)),
      delete: jest.fn().mockResolvedValue({ affected: 1 }),
    };
    codes = {
      createQueryBuilder: jest.fn(),
      save: jest.fn((value: unknown) => Promise.resolve(value)),
      update: jest.fn().mockResolvedValue({ affected: 1 }),
    };
    sessions = {
      update: jest.fn().mockResolvedValue({ affected: 1 }),
    };
    manager = {
      getRepository: jest.fn((entity: unknown) => {
        if (entity === Device) return devices;
        if (entity === DeviceCredential) return credentials;
        if (entity === DeviceProvisioningCode) return codes;
        if (entity === DeviceSession) return sessions;
        throw new Error('Unexpected repository');
      }),
    };
    dataSource = {
      transaction: jest.fn((run: (value: typeof manager) => Promise<unknown>) =>
        run(manager),
      ),
    };
    jwt = {
      signAsync: jest.fn().mockResolvedValue('signed-access-token'),
      verifyAsync: jest.fn(),
    };
    audit = { record: jest.fn().mockResolvedValue(undefined) };
    gateway = { disconnectDevice: jest.fn() };
    service = new DeviceAuthService(
      dataSource as never,
      devices as never,
      credentials as never,
      codes as never,
      jwt as never,
      {
        get: jest.fn((_key: string, fallback: unknown) => fallback),
        getOrThrow: jest.fn().mockReturnValue('device-jwt-secret'),
      } as never,
      audit as never,
      gateway as never,
    );
    jest.mocked(argon2.verify).mockResolvedValue(true);
  });

  async function pairWith(code: ReturnType<typeof provisioningCode>) {
    codes.createQueryBuilder.mockReturnValue(queryBuilder(code));
    return service.pair({
      organizationSlug: organization.slug,
      identifier: device.identifier,
      code: '123456',
      appVersion: '1.0.0',
    });
  }

  function invitationWith(record: ReturnType<typeof provisioningCode> | null) {
    codes.createQueryBuilder.mockReturnValue(queryBuilder(record));
  }

  it('rejects an expired spoken code', async () => {
    await expect(
      pairWith(provisioningCode({ expiresAt: new Date(Date.now() - 1) })),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('increments the attempt count for a wrong spoken code', async () => {
    const code = provisioningCode();
    jest.mocked(argon2.verify).mockResolvedValueOnce(false);
    await expect(pairWith(code)).rejects.toBeInstanceOf(UnauthorizedException);
    expect(code.attemptCount).toBe(1);
    expect(codes.save).toHaveBeenCalledWith(code);
  });

  it('revokes a spoken code when the wrong attempt reaches the ceiling', async () => {
    const code = provisioningCode({ attemptCount: 4 });
    jest.mocked(argon2.verify).mockResolvedValueOnce(false);
    await expect(pairWith(code)).rejects.toBeInstanceOf(UnauthorizedException);
    expect(code.attemptCount).toBe(5);
    expect(code.revokedAt).toBeInstanceOf(Date);
  });

  it('rejects pairing when the device already has a credential', async () => {
    credentials.exists.mockResolvedValueOnce(true);
    await expect(pairWith(provisioningCode())).rejects.toBeInstanceOf(
      ConflictException,
    );
  });

  it('rejects a spoken code whose attempt ceiling was already reached', async () => {
    await expect(
      pairWith(provisioningCode({ attemptCount: 5 })),
    ).rejects.toBeInstanceOf(HttpException);
    expect(argon2.verify).not.toHaveBeenCalled();
  });

  it('rejects malformed, unknown, tampered, and expired setup links', async () => {
    await expect(service.resolveInvitation('malformed')).rejects.toBeInstanceOf(
      UnauthorizedException,
    );

    invitationWith(null);
    await expect(
      service.resolveInvitation('selector.secret'),
    ).rejects.toBeInstanceOf(UnauthorizedException);

    const tampered = provisioningCode();
    invitationWith(tampered);
    jest.mocked(argon2.verify).mockResolvedValueOnce(false);
    await expect(
      service.resolveInvitation('selector.tampered'),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(tampered.attemptCount).toBe(1);
    expect(codes.save).toHaveBeenCalledWith(tampered);

    invitationWith(provisioningCode({ expiresAt: new Date(Date.now() - 1) }));
    await expect(
      service.resolveInvitation('selector.secret'),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('rejects a wrong long-lived credential', async () => {
    credentials.createQueryBuilder.mockReturnValue(
      queryBuilder({
        deviceId: device.id,
        organizationId: organization.id,
        credentialHash: 'credential-hash',
        device,
      }),
    );
    jest.mocked(argon2.verify).mockResolvedValueOnce(false);
    await expect(
      service.exchangeCredential(device.id, 'wrong'),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('updates lastUsedAt after a successful credential exchange', async () => {
    const record = {
      deviceId: device.id,
      organizationId: organization.id,
      credentialHash: 'credential-hash',
      lastUsedAt: null as Date | null,
      device,
    };
    credentials.createQueryBuilder.mockReturnValue(queryBuilder(record));
    await expect(
      service.exchangeCredential(device.id, 'correct'),
    ).resolves.toMatchObject({ accessToken: 'signed-access-token' });
    expect(record.lastUsedAt).toBeInstanceOf(Date);
    expect(credentials.save).toHaveBeenCalledWith(record);
  });

  it('rotates the credential and rejects the previous secret', async () => {
    const record = {
      deviceId: device.id,
      organizationId: organization.id,
      credentialHash: 'hash:old-credential',
      rotatedAt: null as Date | null,
      lastUsedAt: null as Date | null,
      device,
    };
    credentials.findOne.mockResolvedValue(record);
    credentials.createQueryBuilder.mockReturnValue(queryBuilder(record));
    jest
      .mocked(argon2.verify)
      .mockImplementation((hash, value) =>
        Promise.resolve(hash === `hash:${String(value)}`),
      );
    const rotated = await service.rotate({
      id: device.id,
      organizationId: organization.id,
      contactId: device.contactId,
      label: device.label,
      capabilities: [],
      principalType: 'device',
    });
    expect(typeof rotated.credential).toBe('string');
    expect(rotated.accessToken).toBe('signed-access-token');
    expect(record.credentialHash).not.toBe('old-hash');
    expect(record.rotatedAt).toBeInstanceOf(Date);
    expect(credentials.save).toHaveBeenCalledWith(record);
    await expect(
      service.exchangeCredential(device.id, 'old-credential'),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('unpairs atomically, closes sessions, and resolves unprovisioned status', async () => {
    credentials.exists.mockResolvedValueOnce(true);
    await service.unpair(organization.id, device.id, 'operator-1');
    expect(credentials.delete).toHaveBeenCalledWith({
      deviceId: device.id,
      organizationId: organization.id,
    });
    expect(sessions.update).toHaveBeenCalled();
    expect(device.status).toBe(DeviceStatus.Unprovisioned);
    expect(gateway.disconnectDevice).toHaveBeenCalledWith(
      device.id,
      'credential_revoked',
    );
  });

  it('marks native pairing hardware as headset-sourced', async () => {
    codes.createQueryBuilder.mockReturnValue(queryBuilder(provisioningCode()));
    await service.pair({
      organizationSlug: organization.slug,
      identifier: device.identifier,
      code: '123456',
      hardwareProfile: {
        manufacturer: 'RealWear',
        model: 'Navigator 500',
        platform: 'Android',
      },
    });
    expect(device.hardwareProfile).toMatchObject({
      manufacturer: 'RealWear',
      model: 'Navigator 500',
      capturedFrom: 'headset',
    });
  });

  it('marks setup-link hardware as browser-sourced', async () => {
    invitationWith(provisioningCode());
    await service.claimInvitation('selector.secret', {
      token: 'selector.secret',
      hardwareProfile: {
        model: 'Navigator 520',
        platform: 'Android',
      },
    });
    expect(device.hardwareProfile).toMatchObject({
      model: 'Navigator 520',
      capturedFrom: 'browser',
    });
  });
});
