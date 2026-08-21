import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, IsNull, Repository } from 'typeorm';
import { AuditService } from '../audit/audit.service';
import type { AuthenticatedDevice } from '../device-gateway/device-auth.types';
import { DeviceGatewayService } from '../device-gateway/device-gateway.service';
import {
  Call,
  CallParticipant,
  CallStatus,
  ControlGrant,
  ControlGrantStatus,
  Device,
  User,
} from '../database/entities';
import type {
  ConfirmControlActionDto,
  GrantControlDto,
  IssueControlActionDto,
  RequestControlGrantDto,
} from './dto/control-grant.dto';

@Injectable()
export class ControlGrantsService {
  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(ControlGrant)
    private readonly grants: Repository<ControlGrant>,
    @InjectRepository(CallParticipant)
    private readonly participants: Repository<CallParticipant>,
    private readonly config: ConfigService,
    private readonly audit: AuditService,
    private readonly gateway: DeviceGatewayService,
  ) {}

  async list(organizationId: string, callId: string) {
    await this.lapseExpired(organizationId, callId);
    const grants = await this.grants.find({
      where: { organizationId, callId },
      relations: { holder: true, device: true },
      order: { requestedAt: 'DESC' },
    });
    return grants.map((grant) => ({
      ...grant,
      holderName: `${grant.holder.firstName} ${grant.holder.lastName}`,
      deviceLabel: grant.device.label,
    }));
  }

  async request(
    organizationId: string,
    callId: string,
    holderUserId: string,
    input: RequestControlGrantDto,
  ) {
    const actions = [...new Set(input.actions)];
    if (!actions.length)
      throw new BadRequestException('Choose at least one control action');
    const call = await this.dataSource
      .getRepository(Call)
      .findOne({ where: { id: callId, organizationId } });
    if (!call || call.status !== CallStatus.Active) {
      throw new ConflictException('Control requires an active consultation');
    }
    const active = await this.participants.find({
      where: { organizationId, callId, leftAt: IsNull() },
    });
    if (!active.some((participant) => participant.userId === holderUserId)) {
      throw new ForbiddenException(
        'The requester must be active in this consultation',
      );
    }
    if (
      !active.some((participant) => participant.deviceId === input.deviceId)
    ) {
      throw new ConflictException(
        'The device is not active in this consultation',
      );
    }
    const device = await this.dataSource
      .getRepository(Device)
      .findOne({ where: { id: input.deviceId, organizationId } });
    if (!device) throw new NotFoundException('Device not found');
    await this.lapseExpired(organizationId);
    if (
      await this.grants.exists({
        where: { deviceId: input.deviceId, releasedAt: IsNull() },
      })
    ) {
      throw new ConflictException(
        'This device already has an open control request or grant',
      );
    }
    const ttl = this.config.get<number>('CONTROL_GRANT_TTL_SECONDS', 600);
    const grant = await this.grants.save({
      organizationId,
      callId,
      deviceId: input.deviceId,
      holderUserId,
      status: ControlGrantStatus.Requested,
      requestedActions: actions,
      grantedActions: [],
      requestedAt: new Date(),
      grantedAt: null,
      expiresAt: new Date(Date.now() + ttl * 1000),
      releasedAt: null,
      releaseReason: null,
      lastIssuedSequence: 0,
      lastExecutedSequence: 0,
    });
    const holder = await this.dataSource.getRepository(User).findOne({
      where: { id: holderUserId, organizationId },
    });
    await this.gateway.publishDeviceEvent(
      input.deviceId,
      organizationId,
      'control.requested',
      {
        grantId: grant.id,
        callId,
        holderUserId,
        holderName: holder
          ? `${holder.firstName} ${holder.lastName}`
          : 'Remote observer',
        actions,
        expiresAt: grant.expiresAt.toISOString(),
      },
    );
    await this.audit.record({
      organizationId,
      actorUserId: holderUserId,
      action: 'control.requested',
      targetType: 'controlGrant',
      targetId: grant.id,
      context: { callId, deviceId: input.deviceId, actions },
    });
    return grant;
  }

  async grant(
    device: AuthenticatedDevice,
    grantId: string,
    input: GrantControlDto,
  ) {
    const grant = await this.getOpenForDevice(device, grantId);
    if (grant.status !== ControlGrantStatus.Requested) {
      throw new ConflictException(
        'Control request is no longer awaiting the wearer',
      );
    }
    const actions = [...new Set(input.actions)];
    if (
      !actions.length ||
      actions.some((action) => !grant.requestedActions.includes(action))
    ) {
      throw new BadRequestException(
        'Granted actions must be a non-empty subset of the request',
      );
    }
    const now = new Date();
    grant.status = ControlGrantStatus.Granted;
    grant.grantedActions = actions;
    grant.grantedAt = now;
    grant.expiresAt = new Date(
      now.getTime() +
        this.config.get<number>('CONTROL_GRANT_TTL_SECONDS', 600) * 1000,
    );
    await this.grants.save(grant);
    await this.gateway.publishDeviceEvent(
      device.id,
      device.organizationId,
      'control.granted',
      {
        grantId: grant.id,
        holderUserId: grant.holderUserId,
        actions,
        expiresAt: grant.expiresAt.toISOString(),
      },
    );
    await this.audit.record({
      organizationId: device.organizationId,
      actorUserId: null,
      action: 'control.granted',
      targetType: 'controlGrant',
      targetId: grant.id,
      context: {
        callId: grant.callId,
        deviceId: device.id,
        wearerGranted: true,
        actions,
      },
    });
    return grant;
  }

  async issueAction(
    organizationId: string,
    callId: string,
    grantId: string,
    holderUserId: string,
    input: IssueControlActionDto,
  ) {
    const frame = await this.dataSource.transaction(async (manager) => {
      const grant = await manager.getRepository(ControlGrant).findOne({
        where: { id: grantId, organizationId, callId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!grant || grant.releasedAt)
        throw new NotFoundException('Open control grant not found');
      if (
        ![ControlGrantStatus.Granted, ControlGrantStatus.Active].includes(
          grant.status,
        )
      ) {
        throw new ConflictException('The wearer has not granted control');
      }
      if (grant.expiresAt <= new Date())
        throw new ConflictException('Control grant has lapsed');
      if (grant.holderUserId !== holderUserId)
        throw new ForbiddenException('You do not hold this device');
      if (!grant.grantedActions.includes(input.action))
        throw new ForbiddenException('Action is outside the granted set');
      grant.lastIssuedSequence += 1;
      await manager.getRepository(ControlGrant).save(grant);
      return {
        deviceId: grant.deviceId,
        frame: {
          v: 1,
          grantId: grant.id,
          seq: grant.lastIssuedSequence,
          action: input.action,
          args: input.args,
        },
      };
    });
    await this.gateway.publishDeviceEvent(
      frame.deviceId,
      organizationId,
      'control.instruction',
      frame.frame,
    );
    return frame.frame;
  }

  async confirmAction(
    device: AuthenticatedDevice,
    grantId: string,
    input: ConfirmControlActionDto,
  ) {
    const grant = await this.getOpenForDevice(device, grantId);
    if (
      ![ControlGrantStatus.Granted, ControlGrantStatus.Active].includes(
        grant.status,
      )
    ) {
      throw new ConflictException('Control is not active');
    }
    if (grant.expiresAt <= new Date())
      throw new ConflictException('Control grant has lapsed');
    if (!grant.grantedActions.includes(input.action))
      throw new ForbiddenException('Action is outside the granted set');
    if (
      input.seq <= grant.lastExecutedSequence ||
      input.seq > grant.lastIssuedSequence
    ) {
      throw new ConflictException(
        'Control sequence was replayed or is out of order',
      );
    }
    grant.lastExecutedSequence = input.seq;
    grant.status = ControlGrantStatus.Active;
    await this.grants.save(grant);
    await this.audit.record({
      organizationId: device.organizationId,
      actorUserId: null,
      action: 'control.action.executed',
      targetType: 'controlGrant',
      targetId: grant.id,
      context: {
        callId: grant.callId,
        deviceId: device.id,
        holderUserId: grant.holderUserId,
        seq: input.seq,
        controlAction: input.action,
        args: input.args,
        result: input.result,
      },
    });
    return grant;
  }

  revokeByDevice(device: AuthenticatedDevice, grantId: string) {
    return this.release(device.organizationId, grantId, null, 'wearer_revoked');
  }

  revokeByHolder(organizationId: string, grantId: string, userId: string) {
    return this.release(organizationId, grantId, userId, 'holder_released');
  }

  async closeForCall(organizationId: string, callId: string, reason: string) {
    const open = await this.grants.find({
      where: { organizationId, callId, releasedAt: IsNull() },
    });
    for (const grant of open)
      await this.release(organizationId, grant.id, null, reason);
  }

  async closeForDeviceInCall(
    organizationId: string,
    callId: string,
    deviceId: string,
    reason: string,
  ) {
    const open = await this.grants.find({
      where: { organizationId, callId, deviceId, releasedAt: IsNull() },
    });
    for (const grant of open)
      await this.release(organizationId, grant.id, null, reason);
  }

  async lapseExpired(organizationId?: string, callId?: string) {
    const builder = this.grants
      .createQueryBuilder('grant')
      .where('grant.releasedAt IS NULL')
      .andWhere('grant.expiresAt <= :now', { now: new Date() });
    if (organizationId)
      builder.andWhere('grant.organizationId = :organizationId', {
        organizationId,
      });
    if (callId) builder.andWhere('grant.callId = :callId', { callId });
    const expired = await builder.getMany();
    for (const grant of expired)
      await this.release(
        grant.organizationId,
        grant.id,
        null,
        'ttl_elapsed',
        true,
      );
    return expired.length;
  }

  private async release(
    organizationId: string,
    grantId: string,
    actorUserId: string | null,
    reason: string,
    lapsed = false,
  ) {
    const grant = await this.grants.findOne({
      where: { id: grantId, organizationId },
    });
    if (!grant) throw new NotFoundException('Control grant not found');
    if (actorUserId && grant.holderUserId !== actorUserId) {
      throw new ForbiddenException('Only the holder may release this grant');
    }
    if (grant.releasedAt) return grant;
    grant.status = lapsed
      ? ControlGrantStatus.Lapsed
      : ControlGrantStatus.Revoked;
    grant.releasedAt = new Date();
    grant.releaseReason = reason;
    await this.grants.save(grant);
    await this.gateway.publishDeviceEvent(
      grant.deviceId,
      organizationId,
      lapsed ? 'control.lapsed' : 'control.revoked',
      {
        grantId: grant.id,
        reason,
      },
    );
    await this.audit.record({
      organizationId,
      actorUserId,
      action: lapsed ? 'control.lapsed' : 'control.revoked',
      targetType: 'controlGrant',
      targetId: grant.id,
      context: { callId: grant.callId, deviceId: grant.deviceId, reason },
    });
    return grant;
  }

  private async getOpenForDevice(device: AuthenticatedDevice, grantId: string) {
    const grant = await this.grants.findOne({
      where: {
        id: grantId,
        deviceId: device.id,
        organizationId: device.organizationId,
        releasedAt: IsNull(),
      },
    });
    if (!grant) throw new NotFoundException('Open control grant not found');
    return grant;
  }
}
