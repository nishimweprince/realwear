import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Brackets, Not, Repository } from 'typeorm';
import { pageResponse } from '../common/dto/page-query.dto';
import { AuditLog, User } from '../database/entities';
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

export interface AuditActor {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  status: User['status'];
  lastLoginAt: Date | null;
  deletedAt: Date | null;
  roles: { id: string; name: string }[];
}

export interface AuditLogDetail extends AuditLog {
  actor: AuditActor | null;
  relatedTargetEvents: AuditLog[];
  actorRecentEvents: AuditLog[];
}

const RELATED_EVENT_LIMIT = 10;

@Injectable()
export class AuditService {
  constructor(
    @InjectRepository(AuditLog)
    private readonly audits: Repository<AuditLog>,
    @InjectRepository(User)
    private readonly users: Repository<User>,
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

  async get(organizationId: string, id: string): Promise<AuditLogDetail> {
    const entry = await this.audits.findOne({ where: { id, organizationId } });
    if (!entry) throw new NotFoundException('Audit record not found');

    const [actor, relatedTargetEvents, actorRecentEvents] = await Promise.all([
      this.resolveActor(organizationId, entry.actorUserId),
      this.findTargetHistory(organizationId, entry),
      this.findActorHistory(organizationId, entry),
    ]);

    return { ...entry, actor, relatedTargetEvents, actorRecentEvents };
  }

  // Actors are resolved separately instead of joined so that a soft-deleted
  // user still reads back on the historical record the audit log preserves.
  private async resolveActor(
    organizationId: string,
    actorUserId: string | null,
  ): Promise<AuditActor | null> {
    if (!actorUserId) return null;
    const user = await this.users.findOne({
      where: { id: actorUserId, organizationId },
      relations: { roles: true },
      withDeleted: true,
    });
    if (!user) return null;
    return {
      id: user.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      status: user.status,
      lastLoginAt: user.lastLoginAt,
      deletedAt: user.deletedAt,
      roles: (user.roles ?? []).map((role) => ({
        id: role.id,
        name: role.name,
      })),
    };
  }

  private findTargetHistory(organizationId: string, entry: AuditLog) {
    if (!entry.targetId) return Promise.resolve([]);
    return this.audits.find({
      where: {
        organizationId,
        targetType: entry.targetType,
        targetId: entry.targetId,
        id: Not(entry.id),
      },
      order: { createdAt: 'DESC' },
      take: RELATED_EVENT_LIMIT,
    });
  }

  private findActorHistory(organizationId: string, entry: AuditLog) {
    if (!entry.actorUserId) return Promise.resolve([]);
    return this.audits.find({
      where: {
        organizationId,
        actorUserId: entry.actorUserId,
        id: Not(entry.id),
      },
      order: { createdAt: 'DESC' },
      take: RELATED_EVENT_LIMIT,
    });
  }
}
