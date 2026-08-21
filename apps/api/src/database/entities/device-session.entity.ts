import {
  Column,
  Entity,
  Index,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { Device } from './device.entity';
import { Organization } from './organization.entity';

@Entity('device_sessions')
export class DeviceSession {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Index()
  @Column('uuid')
  organizationId!: string;

  @ManyToOne(() => Organization, { onDelete: 'CASCADE' })
  organization!: Organization;

  @Index()
  @Column('uuid')
  deviceId!: string;

  @ManyToOne(() => Device, { onDelete: 'CASCADE' })
  device!: Device;

  @Index({ unique: true })
  @Column({ type: 'varchar', length: 120 })
  gatewaySessionId!: string;

  @Column({ type: 'timestamptz' })
  connectedAt!: Date;

  @Column({ type: 'timestamptz' })
  lastHeartbeatAt!: Date;

  @Column({ type: 'timestamptz', nullable: true })
  disconnectedAt!: Date | null;

  @Column({ type: 'varchar', length: 40, nullable: true })
  appVersion!: string | null;
}
