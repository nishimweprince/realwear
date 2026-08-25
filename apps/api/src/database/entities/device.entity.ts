import { Column, Entity, Index, ManyToOne } from 'typeorm';
import { BaseEntity } from '../../common/entities/base.entity';
import { Contact } from './contact.entity';
import { DeviceStatus, DeviceType } from './enums';
import { Organization } from './organization.entity';

// Snapshot of what the endpoint reported about itself during enrollment. Every
// field is best-effort: browsers vary in what they expose, so nulls are normal.
export interface HardwareProfile {
  userAgent: string | null;
  manufacturer: string | null;
  platform: string | null;
  platformVersion: string | null;
  model: string | null;
  browserBrands: { brand: string; version: string }[];
  mobile: boolean | null;
  screen: { width: number; height: number; pixelRatio: number } | null;
  hardwareConcurrency: number | null;
  deviceMemoryGb: number | null;
  languages: string[];
  timeZone: string | null;
  media: {
    videoInputs: number;
    audioInputs: number;
    audioOutputs: number;
  } | null;
  capturedFrom: 'browser' | 'headset';
}

@Entity('devices')
@Index(['organizationId', 'identifier'], {
  unique: true,
  where: '"deletedAt" IS NULL',
})
@Index(['organizationId', 'internalId'], {
  unique: true,
  where: '"deletedAt" IS NULL AND "internalId" IS NOT NULL',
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

  // Human-readable workspace handle (ACME-0042). Server-assigned on create;
  // nullable so rows predating the backfill remain valid.
  @Column({ type: 'varchar', length: 32, nullable: true })
  internalId!: string | null;

  @Column({
    type: 'enum',
    enum: DeviceStatus,
    default: DeviceStatus.Unprovisioned,
  })
  status!: DeviceStatus;

  @Column({ type: 'jsonb', nullable: true })
  hardwareProfile!: HardwareProfile | null;

  @Column({ type: 'timestamptz', nullable: true })
  hardwareProfileCapturedAt!: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  lastSeenAt!: Date | null;

  @Column({ type: 'varchar', length: 40, nullable: true })
  appVersion!: string | null;
}
