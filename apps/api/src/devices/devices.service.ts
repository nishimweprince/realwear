import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Brackets, DataSource, Repository } from 'typeorm';
import { PageQueryDto, pageResponse } from '../common/dto/page-query.dto';
import { Contact, Device, DeviceStatus } from '../database/entities';
import { allocateInternalId } from './device-internal-id';
import { CreateDeviceDto, UpdateDeviceDto } from './dto/device.dto';

const UNIQUE_VIOLATION = '23505';

@Injectable()
export class DevicesService {
  constructor(
    private readonly dataSource: DataSource,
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
            .orWhere('device.internalId ILIKE :search', {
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
      'internalId',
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
    // The advisory lock in allocateInternalId serializes same-organization
    // creates; the partial unique index is the backstop, so a losing race is
    // retried once rather than surfacing as a 500.
    try {
      return await this.saveWithInternalId(organizationId, input);
    } catch (error) {
      if ((error as { code?: string }).code !== UNIQUE_VIOLATION) throw error;
      return this.saveWithInternalId(organizationId, input);
    }
  }

  private saveWithInternalId(organizationId: string, input: CreateDeviceDto) {
    return this.dataSource.transaction(async (manager) => {
      const internalId = await allocateInternalId(manager, organizationId);
      const repository = manager.getRepository(Device);
      return repository.save(
        repository.create({
          organizationId,
          contactId: input.contactId,
          label: input.label.trim(),
          type: input.type,
          identifier: input.identifier.trim(),
          internalId,
          status: DeviceStatus.Unprovisioned,
          hardwareProfile: null,
          hardwareProfileCapturedAt: null,
          appVersion: null,
          lastSeenAt: null,
        }),
      );
    });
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
    // Presence and reported app version are gateway-owned operational facts.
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
