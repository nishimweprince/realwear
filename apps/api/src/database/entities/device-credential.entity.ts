import {
  Column,
  Entity,
  Index,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { Device } from './device.entity';
import { Organization } from './organization.entity';

@Entity('device_credentials')
@Index(['deviceId'], { unique: true })
export class DeviceCredential {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Index()
  @Column('uuid')
  organizationId!: string;

  @ManyToOne(() => Organization, { onDelete: 'CASCADE' })
  organization!: Organization;

  @Column('uuid')
  deviceId!: string;

  @ManyToOne(() => Device, { onDelete: 'CASCADE' })
  device!: Device;

  @Column({ type: 'varchar', select: false })
  credentialHash!: string;

  @Column({ type: 'jsonb', default: [] })
  capabilities!: string[];

  @Column({ type: 'timestamptz' })
  issuedAt!: Date;

  @Column({ type: 'timestamptz', nullable: true })
  rotatedAt!: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  lastUsedAt!: Date | null;
}
