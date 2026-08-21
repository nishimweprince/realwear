import {
  Column,
  Entity,
  Index,
  ManyToMany,
  ManyToOne,
  OneToMany,
} from 'typeorm';
import { BaseEntity } from '../../common/entities/base.entity';
import { ContactGroup } from './contact-group.entity';
import { Device } from './device.entity';
import { Organization } from './organization.entity';

@Entity('contacts')
export class Contact extends BaseEntity {
  @Index()
  @Column('uuid')
  organizationId!: string;

  @ManyToOne(() => Organization, { onDelete: 'CASCADE' })
  organization!: Organization;

  @Column({ length: 160 })
  displayName!: string;

  @Column({ type: 'varchar', length: 254, nullable: true })
  email!: string | null;

  @Column({ type: 'varchar', length: 40, nullable: true })
  phone!: string | null;

  @Column({ type: 'varchar', length: 160, nullable: true })
  externalRef!: string | null;

  @Column({ type: 'jsonb', default: {} })
  metadata!: Record<string, unknown>;

  @ManyToMany(() => ContactGroup, (group) => group.members)
  groups!: ContactGroup[];

  @OneToMany(() => Device, (device) => device.contact)
  devices!: Device[];
}
