import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Brackets, Repository } from 'typeorm';
import { PageQueryDto, pageResponse } from '../common/dto/page-query.dto';
import { Contact, Device } from '../database/entities';
import { CreateDeviceDto, UpdateDeviceDto } from './dto/device.dto';

@Injectable()
export class DevicesService {
  constructor(
    @InjectRepository(Device) private readonly devices: Repository<Device>,
    @InjectRepository(Contact)
    private readonly contacts: Repository<Contact>,
  ) {}

  async list(organizationId: string, query: PageQueryDto) {
    const builder = this.devices
      .createQueryBuilder('device')
      .leftJoinAndSelect('device.contact', 'contact')
      .where('device.organizationId = :organizationId', { organizationId })
      .andWhere('device.deletedAt IS NULL');
    if (query.search) {
      builder.andWhere(
        new Brackets((search) => {
          search
            .where('device.label ILIKE :search', {
              search: '%' + query.search + '%',
            })
            .orWhere('device.identifier ILIKE :search', {
              search: '%' + query.search + '%',
            })
            .orWhere('contact.displayName ILIKE :search', {
              search: '%' + query.search + '%',
            });
        }),
      );
    }
    if (query.filter) {
      try {
        const filters = JSON.parse(query.filter) as Record<string, unknown>;
        if (typeof filters.status === 'string') {
          builder.andWhere('device.status = :status', {
            status: filters.status,
          });
        }
        if (typeof filters.type === 'string') {
          builder.andWhere('device.type = :type', { type: filters.type });
        }
      } catch {
        // Invalid optional filters are ignored; DTO validation covers required fields.
      }
    }
    const allowedSort = new Set([
      'label',
      'type',
      'status',
      'lastSeenAt',
      'createdAt',
    ]);
    const [field, requestedDirection] = (query.sort ?? 'label:asc').split(':');
    const sort = allowedSort.has(field) ? field : 'label';
    const direction = requestedDirection === 'desc' ? 'DESC' : 'ASC';
    const [data, total] = await builder
      .orderBy('device.' + sort, direction)
      .skip((query.page - 1) * query.pageSize)
      .take(query.pageSize)
      .getManyAndCount();
    return pageResponse(data, total, query);
  }

  async create(organizationId: string, input: CreateDeviceDto) {
    await this.assertContact(organizationId, input.contactId);
    if (
      await this.devices.exists({
        where: { organizationId, identifier: input.identifier.trim() },
      })
    ) {
      throw new ConflictException(
        'A device with this identifier already exists',
      );
    }
    return this.devices.save(
      this.devices.create({
        organizationId,
        contactId: input.contactId,
        label: input.label.trim(),
        type: input.type,
        identifier: input.identifier.trim(),
        status: input.status,
        appVersion: input.appVersion?.trim() ?? null,
        lastSeenAt: null,
      }),
    );
  }

  async get(organizationId: string, id: string) {
    const device = await this.devices.findOne({
      where: { id, organizationId },
      relations: { contact: true },
    });
    if (!device) throw new NotFoundException('Device not found');
    return device;
  }

  async update(organizationId: string, id: string, input: UpdateDeviceDto) {
    const device = await this.get(organizationId, id);
    if (input.contactId) {
      await this.assertContact(organizationId, input.contactId);
      device.contactId = input.contactId;
    }
    if (input.label) device.label = input.label.trim();
    if (input.type) device.type = input.type;
    if (input.identifier) device.identifier = input.identifier.trim();
    if (input.status) device.status = input.status;
    if (input.appVersion !== undefined) {
      device.appVersion = input.appVersion.trim();
    }
    return this.devices.save(device);
  }

  async remove(organizationId: string, id: string) {
    const device = await this.get(organizationId, id);
    await this.devices.softRemove(device);
  }

  private async assertContact(organizationId: string, contactId: string) {
    if (
      !(await this.contacts.exists({
        where: { id: contactId, organizationId },
      }))
    ) {
      throw new NotFoundException('Contact not found');
    }
  }
}
