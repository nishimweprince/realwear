import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Brackets, Repository } from 'typeorm';
import { pageResponse } from '../common/dto/page-query.dto';
import { AuditLog } from '../database/entities';
import { AuditQueryDto } from './dto/audit-query.dto';

export interface RecordAuditInput {
  organizationId: string;
  actorUserId?: string | null;
  action: string;
  targetType: string;
  targetId?: string | null;
  ip?: string | null;
  userAgent?: string | null;
  context?: Record<string, unknown>;
}

@Injectable()
export class AuditService {
  constructor(
    @InjectRepository(AuditLog)
    private readonly audits: Repository<AuditLog>,
  ) {}

  record(input: RecordAuditInput) {
    return this.audits.save(
      this.audits.create({
        actorUserId: null,
        targetId: null,
        ip: null,
        userAgent: null,
        context: {},
        ...input,
      }),
    );
  }

  async list(organizationId: string, query: AuditQueryDto) {
    const builder = this.audits
      .createQueryBuilder('audit')
      .where('audit.organizationId = :organizationId', { organizationId });

    if (query.actorUserId) {
      builder.andWhere('audit.actorUserId = :actorUserId', {
        actorUserId: query.actorUserId,
      });
    }
    if (query.action) {
      builder.andWhere('audit.action = :action', { action: query.action });
    }
    if (query.targetType) {
      builder.andWhere('audit.targetType = :targetType', {
        targetType: query.targetType,
      });
    }
    if (query.from) {
      builder.andWhere('audit.createdAt >= :from', { from: query.from });
    }
    if (query.to) {
      builder.andWhere('audit.createdAt <= :to', { to: query.to });
    }
    if (query.search) {
      builder.andWhere(
        new Brackets((search) => {
          search
            .where('audit.action ILIKE :search', {
              search: '%' + query.search + '%',
            })
            .orWhere('audit.targetType ILIKE :search', {
              search: '%' + query.search + '%',
            })
            .orWhere('audit.targetId ILIKE :search', {
              search: '%' + query.search + '%',
            });
        }),
      );
    }

    const allowedSort = new Set(['createdAt', 'action', 'targetType']);
    const [requestedSort, requestedDirection] = (
      query.sort ?? 'createdAt:desc'
    ).split(':');
    const sort = allowedSort.has(requestedSort) ? requestedSort : 'createdAt';
    const direction = requestedDirection === 'asc' ? 'ASC' : 'DESC';
    const [data, total] = await builder
      .orderBy('audit.' + sort, direction)
      .skip((query.page - 1) * query.pageSize)
      .take(query.pageSize)
      .getManyAndCount();
    return pageResponse(data, total, query);
  }
}
