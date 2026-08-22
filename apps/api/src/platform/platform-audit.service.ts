import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Brackets, Repository } from 'typeorm';
import { pageResponse } from '../common/dto/page-query.dto';
import { PlatformAuditLog, PlatformUser } from '../database/entities';
import { PlatformAuditQueryDto } from './dto/platform-audit-query.dto';

export interface RecordPlatformAuditInput {
  platformUserId?: string | null;
  organizationId?: string | null;
  action: string;
  targetType: string;
  targetId?: string | null;
  ip?: string | null;
  userAgent?: string | null;
  context?: Record<string, unknown>;
}

@Injectable()
export class PlatformAuditService {
  constructor(
    @InjectRepository(PlatformAuditLog)
    private readonly audits: Repository<PlatformAuditLog>,
    @InjectRepository(PlatformUser)
    private readonly users: Repository<PlatformUser>,
  ) {}

  record(input: RecordPlatformAuditInput) {
    return this.audits.save(
      this.audits.create({
        platformUserId: null,
        organizationId: null,
        targetId: null,
        ip: null,
        userAgent: null,
        context: {},
        ...input,
      }),
    );
  }

  async list(query: PlatformAuditQueryDto) {
    const builder = this.audits.createQueryBuilder('audit');
    if (query.platformUserId) {
      builder.andWhere('audit.platformUserId = :platformUserId', {
        platformUserId: query.platformUserId,
      });
    }
    if (query.organizationId) {
      builder.andWhere('audit.organizationId = :organizationId', {
        organizationId: query.organizationId,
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
    if (query.search) {
      builder.andWhere(
        new Brackets((search) =>
          search
            .where('audit.action ILIKE :search', {
              search: `%${query.search}%`,
            })
            .orWhere('audit.targetType ILIKE :search', {
              search: `%${query.search}%`,
            })
            .orWhere('audit.targetId ILIKE :search', {
              search: `%${query.search}%`,
            }),
        ),
      );
    }
    const allowedSort = new Set(['createdAt', 'action', 'targetType']);
    const [requested, direction] = (query.sort ?? 'createdAt:desc').split(':');
    const sort = allowedSort.has(requested) ? requested : 'createdAt';
    const [data, total] = await builder
      .orderBy(`audit.${sort}`, direction === 'asc' ? 'ASC' : 'DESC')
      .skip((query.page - 1) * query.pageSize)
      .take(query.pageSize)
      .getManyAndCount();
    return pageResponse(data, total, query);
  }

  async get(id: string) {
    const audit = await this.audits.findOneBy({ id });
    if (!audit) throw new NotFoundException('Platform audit record not found');
    const actor = audit.platformUserId
      ? await this.users.findOne({
          where: { id: audit.platformUserId },
          relations: { roles: true },
          withDeleted: true,
        })
      : null;
    return {
      ...audit,
      actor: actor
        ? {
            id: actor.id,
            email: actor.email,
            firstName: actor.firstName,
            lastName: actor.lastName,
            status: actor.status,
            roles: actor.roles.map((role) => role.name),
          }
        : null,
    };
  }
}
