import { Column, Entity, Index, ManyToOne } from 'typeorm';
import { BaseEntity } from '../../common/entities/base.entity';
import { Contact } from './contact.entity';
import { DeviceStatus, DeviceType } from './enums';
import { Organization } from './organization.entity';

@Entity('devices')
@Index(['organizationId', 'identifier'], {
  unique: true,
  where: '"deletedAt" IS NULL',
})
export class Device extends BaseEntity {
  @Index()
  @Column('uuid')
  organizationId!: string;

  @ManyToOne(() => Organization, { onDelete: 'CASCADE' })
  organization!: Organization;

  @Column('uuid')
  contactId!: string;

  @ManyToOne(() => Contact, (contact) => contact.devices, {
    onDelete: 'RESTRICT',
  })
  contact!: Contact;

  @Column({ length: 120 })
  label!: string;

  @Column({ type: 'enum', enum: DeviceType })
  type!: DeviceType;

  @Column({ length: 160 })
  identifier!: string;

  @Column({
    type: 'enum',
    enum: DeviceStatus,
    default: DeviceStatus.Unprovisioned,
  })
  status!: DeviceStatus;

  @Column({ type: 'timestamptz', nullable: true })
  lastSeenAt!: Date | null;

  @Column({ type: 'varchar', length: 40, nullable: true })
  appVersion!: string | null;
}
