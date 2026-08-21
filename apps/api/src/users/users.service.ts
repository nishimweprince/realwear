import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import * as argon2 from 'argon2';
import { randomBytes } from 'node:crypto';
import { Brackets, Repository } from 'typeorm';
import { PageQueryDto, pageResponse } from '../common/dto/page-query.dto';
import { User } from '../database/entities';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User) private readonly users: Repository<User>,
  ) {}

  async list(organizationId: string, query: PageQueryDto) {
    const builder = this.users
      .createQueryBuilder('user')
      .leftJoinAndSelect('user.roles', 'role')
      .where('user.organizationId = :organizationId', { organizationId })
      .andWhere('user.deletedAt IS NULL');
    if (query.search) {
      builder.andWhere(
        new Brackets((search) => {
          search
            .where('user.firstName ILIKE :search', {
              search: '%' + query.search + '%',
            })
            .orWhere('user.lastName ILIKE :search', {
              search: '%' + query.search + '%',
            })
            .orWhere('user.email ILIKE :search', {
              search: '%' + query.search + '%',
            });
        }),
      );
    }
    const filters = this.parseFilters(query.filter, ['status']);
    if (filters.status) {
      builder.andWhere('user.status = :status', { status: filters.status });
    }
    const allowedSort = new Set([
      'firstName',
      'lastName',
      'email',
      'status',
      'createdAt',
    ]);
    const [field, requestedDirection] = (query.sort ?? 'createdAt:desc').split(
      ':',
    );
    const sort = allowedSort.has(field) ? field : 'createdAt';
    const direction = requestedDirection === 'asc' ? 'ASC' : 'DESC';
    const [data, total] = await builder
      .orderBy('user.' + sort, direction)
      .skip((query.page - 1) * query.pageSize)
      .take(query.pageSize)
      .getManyAndCount();
    return pageResponse(data, total, query);
  }

  async create(organizationId: string, input: CreateUserDto) {
    const email = input.email.toLowerCase().trim();
    if (await this.users.exists({ where: { organizationId, email } })) {
      throw new ConflictException('A user with this email already exists');
    }
    const password =
      input.temporaryPassword ?? randomBytes(32).toString('base64url');
    return this.users.save(
      this.users.create({
        organizationId,
        email,
        firstName: input.firstName.trim(),
        lastName: input.lastName.trim(),
        status: input.status,
        passwordHash: await argon2.hash(password),
        lastLoginAt: null,
        roles: [],
      }),
    );
  }

  async get(organizationId: string, id: string) {
    const user = await this.users.findOne({
      where: { id, organizationId },
      relations: { roles: true },
    });
    if (!user) {
      throw new NotFoundException('User not found');
    }
    return user;
  }

  async update(organizationId: string, id: string, input: UpdateUserDto) {
    const user = await this.get(organizationId, id);
    Object.assign(user, {
      ...(input.firstName ? { firstName: input.firstName.trim() } : {}),
      ...(input.lastName ? { lastName: input.lastName.trim() } : {}),
      ...(input.status ? { status: input.status } : {}),
    });
    return this.users.save(user);
  }

  async remove(organizationId: string, id: string, actorUserId: string) {
    if (id === actorUserId) {
      throw new ConflictException('You cannot delete your own account');
    }
    const user = await this.get(organizationId, id);
    await this.users.softRemove(user);
  }

  private parseFilters(raw: string | undefined, allowed: string[]) {
    if (!raw) return {} as Record<string, string>;
    try {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      return Object.fromEntries(
        Object.entries(parsed).filter(
          ([key, value]) => allowed.includes(key) && typeof value === 'string',
        ),
      ) as Record<string, string>;
    } catch {
      return {};
    }
  }
}
