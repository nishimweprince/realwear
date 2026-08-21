import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AuditService } from '../audit/audit.service';
import { PageQueryDto, pageResponse } from '../common/dto/page-query.dto';
import { Call, CallAsset, CallParticipant } from '../database/entities';

@Injectable()
export class CallsService {
  constructor(
    @InjectRepository(Call) private readonly calls: Repository<Call>,
    @InjectRepository(CallParticipant)
    private readonly participants: Repository<CallParticipant>,
    @InjectRepository(CallAsset)
    private readonly assets: Repository<CallAsset>,
    private readonly audit: AuditService,
  ) {}

  async list(organizationId: string, query: PageQueryDto) {
    const builder = this.calls
      .createQueryBuilder('call')
      .loadRelationCountAndMap('call.participantCount', 'call.participants')
      .loadRelationCountAndMap('call.assetCount', 'call.assets')
      .where('call.organizationId = :organizationId', { organizationId })
      .andWhere('call.deletedAt IS NULL');
    if (query.filter) {
      try {
        const filters = JSON.parse(query.filter) as Record<string, unknown>;
        if (typeof filters.status === 'string') {
          builder.andWhere('call.status = :status', { status: filters.status });
        }
        if (typeof filters.mode === 'string') {
          builder.andWhere('call.mode = :mode', { mode: filters.mode });
        }
      } catch {
        // Invalid optional filters are ignored.
      }
    }
    const allowedSort = new Set([
      'createdAt',
      'startedAt',
      'endedAt',
      'status',
    ]);
    const [field, requestedDirection] = (query.sort ?? 'createdAt:desc').split(
      ':',
    );
    const sort = allowedSort.has(field) ? field : 'createdAt';
    const direction = requestedDirection === 'asc' ? 'ASC' : 'DESC';
    const [data, total] = await builder
      .orderBy('call.' + sort, direction)
      .skip((query.page - 1) * query.pageSize)
      .take(query.pageSize)
      .getManyAndCount();
    return pageResponse(data, total, query);
  }

  async get(
    organizationId: string,
    id: string,
    actor: { id: string; ip?: string; userAgent?: string },
  ) {
    const call = await this.calls.findOne({ where: { id, organizationId } });
    if (!call) throw new NotFoundException('Call not found');
    await this.audit.record({
      organizationId,
      actorUserId: actor.id,
      action: 'call.view',
      targetType: 'call',
      targetId: call.id,
      ip: actor.ip,
      userAgent: actor.userAgent,
    });
    return call;
  }

  async listParticipants(organizationId: string, callId: string) {
    await this.assertCall(organizationId, callId);
    return this.participants.find({
      where: { organizationId, callId },
      order: { joinedAt: 'ASC' },
    });
  }

  async listAssets(organizationId: string, callId: string) {
    await this.assertCall(organizationId, callId);
    return this.assets.find({
      where: { organizationId, callId },
      order: { capturedAt: 'DESC' },
    });
  }

  private async assertCall(organizationId: string, id: string) {
    if (!(await this.calls.exists({ where: { id, organizationId } }))) {
      throw new NotFoundException('Call not found');
    }
  }
}
