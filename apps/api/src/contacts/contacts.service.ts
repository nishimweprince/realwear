import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Brackets, Repository } from 'typeorm';
import { PageQueryDto, pageResponse } from '../common/dto/page-query.dto';
import { Contact, User } from '../database/entities';
import { CreateContactDto, UpdateContactDto } from './dto/contact.dto';

@Injectable()
export class ContactsService {
  constructor(
    @InjectRepository(Contact)
    private readonly contacts: Repository<Contact>,
    @InjectRepository(User)
    private readonly users: Repository<User>,
  ) {}

  async list(organizationId: string, query: PageQueryDto) {
    const builder = this.contacts
      .createQueryBuilder('contact')
      .leftJoinAndSelect('contact.linkedUser', 'linkedUser')
      .loadRelationCountAndMap('contact.deviceCount', 'contact.devices')
      .where('contact.organizationId = :organizationId', { organizationId })
      .andWhere('contact.deletedAt IS NULL');
    if (query.search) {
      const digits = query.search.replace(/\D/g, '');
      builder.andWhere(
        new Brackets((search) => {
          search
            .where('contact.displayName ILIKE :search', {
              search: '%' + query.search + '%',
            })
            .orWhere('contact.email ILIKE :search', {
              search: '%' + query.search + '%',
            })
            .orWhere('contact.externalRef ILIKE :search', {
              search: '%' + query.search + '%',
            });
          // Numbers are stored in E.164, so a number typed with spaces or
          // brackets is matched against the stored digits alone.
          if (digits) {
            search.orWhere(
              "regexp_replace(contact.phone, '[^0-9]', '', 'g') LIKE :digits",
              { digits: '%' + digits + '%' },
            );
          }
        }),
      );
    }
    const allowedSort = new Set(['displayName', 'email', 'createdAt']);
    const [field, requestedDirection] = (query.sort ?? 'displayName:asc').split(
      ':',
    );
    const sort = allowedSort.has(field) ? field : 'displayName';
    const direction = requestedDirection === 'desc' ? 'DESC' : 'ASC';
    const [data, total] = await builder
      .orderBy('contact.' + sort, direction)
      .skip((query.page - 1) * query.pageSize)
      .take(query.pageSize)
      .getManyAndCount();
    return pageResponse(data, total, query);
  }

  async create(organizationId: string, input: CreateContactDto) {
    await this.assertLinkedUser(organizationId, input.linkedUserId);
    return this.contacts.save(
      this.contacts.create({
        organizationId,
        displayName: input.displayName.trim(),
        email: input.email?.toLowerCase() ?? null,
        phone: input.phone?.trim() ?? null,
        externalRef: input.externalRef?.trim() ?? null,
        metadata: input.metadata ?? {},
        linkedUserId: input.linkedUserId ?? null,
      }),
    );
  }

  async get(organizationId: string, id: string) {
    const contact = await this.contacts.findOne({
      where: { id, organizationId },
      relations: { devices: true, groups: true, linkedUser: true },
    });
    if (!contact) throw new NotFoundException('Contact not found');
    return contact;
  }

  async update(organizationId: string, id: string, input: UpdateContactDto) {
    const contact = await this.get(organizationId, id);
    if (input.displayName) contact.displayName = input.displayName.trim();
    if (input.email !== undefined) contact.email = input.email.toLowerCase();
    if (input.phone !== undefined) contact.phone = input.phone.trim();
    if (input.externalRef !== undefined) {
      contact.externalRef = input.externalRef.trim();
    }
    if (input.metadata !== undefined) contact.metadata = input.metadata;
    if (input.linkedUserId !== undefined) {
      await this.assertLinkedUser(organizationId, input.linkedUserId, id);
      contact.linkedUserId = input.linkedUserId;
    }
    return this.contacts.save(contact);
  }

  async remove(organizationId: string, id: string) {
    const contact = await this.get(organizationId, id);
    if (contact.devices.length > 0) {
      throw new ConflictException(
        'Reassign or remove this contact’s devices before deleting it',
      );
    }
    await this.contacts.softRemove(contact);
  }

  private async assertLinkedUser(
    organizationId: string,
    linkedUserId: string | null | undefined,
    currentContactId?: string,
  ) {
    if (!linkedUserId) return;
    if (
      !(await this.users.exists({
        where: { id: linkedUserId, organizationId },
      }))
    ) {
      throw new NotFoundException('Linked user not found');
    }
    const existing = await this.contacts.findOne({
      where: { organizationId, linkedUserId },
    });
    if (existing && existing.id !== currentContactId) {
      throw new ConflictException('This user is already linked to a contact');
    }
  }
}
