import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Brackets, In, Repository } from 'typeorm';
import { PageQueryDto, pageResponse } from '../common/dto/page-query.dto';
import { Contact, ContactGroup } from '../database/entities';
import {
  CreateContactGroupDto,
  SetContactGroupMembersDto,
  UpdateContactGroupDto,
} from './dto/contact-group.dto';

@Injectable()
export class ContactGroupsService {
  constructor(
    @InjectRepository(ContactGroup)
    private readonly groups: Repository<ContactGroup>,
    @InjectRepository(Contact)
    private readonly contacts: Repository<Contact>,
  ) {}

  async list(organizationId: string, query: PageQueryDto) {
    const builder = this.groups
      .createQueryBuilder('group')
      .loadRelationCountAndMap('group.memberCount', 'group.members')
      .where('group.organizationId = :organizationId', { organizationId })
      .andWhere('group.deletedAt IS NULL');
    if (query.search) {
      builder.andWhere(
        new Brackets((search) => {
          search
            .where('group.name ILIKE :search', {
              search: '%' + query.search + '%',
            })
            .orWhere('group.description ILIKE :search', {
              search: '%' + query.search + '%',
            });
        }),
      );
    }
    const allowedSort = new Set(['name', 'createdAt']);
    const [field, requestedDirection] = (query.sort ?? 'name:asc').split(':');
    const sort = allowedSort.has(field) ? field : 'name';
    const direction = requestedDirection === 'desc' ? 'DESC' : 'ASC';
    const [data, total] = await builder
      .orderBy('group.' + sort, direction)
      .skip((query.page - 1) * query.pageSize)
      .take(query.pageSize)
      .getManyAndCount();
    return pageResponse(data, total, query);
  }

  async create(organizationId: string, input: CreateContactGroupDto) {
    if (
      await this.groups.exists({
        where: { organizationId, name: input.name.trim() },
      })
    ) {
      throw new ConflictException(
        'A contact group with this name already exists',
      );
    }
    return this.groups.save(
      this.groups.create({
        organizationId,
        name: input.name.trim(),
        description: input.description.trim(),
        members: [],
      }),
    );
  }

  async get(organizationId: string, id: string) {
    const group = await this.groups.findOne({
      where: { id, organizationId },
      relations: { members: true },
    });
    if (!group) throw new NotFoundException('Contact group not found');
    return group;
  }

  async update(
    organizationId: string,
    id: string,
    input: UpdateContactGroupDto,
  ) {
    const group = await this.get(organizationId, id);
    if (input.name) group.name = input.name.trim();
    if (input.description !== undefined) {
      group.description = input.description.trim();
    }
    return this.groups.save(group);
  }

  async setMembers(
    organizationId: string,
    id: string,
    input: SetContactGroupMembersDto,
  ) {
    const group = await this.get(organizationId, id);
    const contacts = input.contactIds.length
      ? await this.contacts.findBy({
          id: In(input.contactIds),
          organizationId,
        })
      : [];
    if (contacts.length !== input.contactIds.length) {
      throw new NotFoundException('One or more contacts were not found');
    }
    group.members = contacts;
    return this.groups.save(group);
  }

  async remove(organizationId: string, id: string) {
    const group = await this.get(organizationId, id);
    await this.groups.softRemove(group);
  }
}
