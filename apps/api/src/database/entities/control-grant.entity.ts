import {
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { Call } from './call.entity';
import { Device } from './device.entity';
import { ControlAction, ControlGrantStatus } from './enums';
import { Organization } from './organization.entity';
import { User } from './user.entity';

@Entity('control_grants')
@Index(['deviceId'], { unique: true, where: '"releasedAt" IS NULL' })
export class ControlGrant {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Index()
  @Column('uuid')
  organizationId!: string;

  @ManyToOne(() => Organization, { onDelete: 'CASCADE' })
  organization!: Organization;

  @Index()
  @Column('uuid')
  callId!: string;

  @ManyToOne(() => Call, { onDelete: 'CASCADE' })
  call!: Call;

  @Index()
  @Column('uuid')
  deviceId!: string;

  @ManyToOne(() => Device, { onDelete: 'CASCADE' })
  device!: Device;

  @Column('uuid')
  holderUserId!: string;

  @ManyToOne(() => User, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'holderUserId' })
  holder!: User;

  @Column({ type: 'enum', enum: ControlGrantStatus })
  status!: ControlGrantStatus;

  @Column({ type: 'enum', enum: ControlAction, array: true })
  requestedActions!: ControlAction[];

  @Column({ type: 'enum', enum: ControlAction, array: true, default: [] })
  grantedActions!: ControlAction[];

  @Column({ type: 'timestamptz' })
  requestedAt!: Date;

  @Column({ type: 'timestamptz', nullable: true })
  grantedAt!: Date | null;

  @Column({ type: 'timestamptz' })
  expiresAt!: Date;

  @Column({ type: 'timestamptz', nullable: true })
  releasedAt!: Date | null;

  @Column({ type: 'varchar', length: 80, nullable: true })
  releaseReason!: string | null;

  @Column({ type: 'integer', default: 0 })
  lastIssuedSequence!: number;

  @Column({ type: 'integer', default: 0 })
  lastExecutedSequence!: number;
}
