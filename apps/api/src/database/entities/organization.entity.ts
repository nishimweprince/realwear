import { Column, Entity, Index, OneToMany } from 'typeorm';
import { BaseEntity } from '../../common/entities/base.entity';
import {
  OrganizationPurgeStatus,
  OrganizationStatus,
  RecordingMode,
} from './enums';
import { User } from './user.entity';

export interface OrganizationSettings {
  defaultRecordingMode: RecordingMode;
  retentionDays: number;
  timezone: string;
}

@Entity('organizations')
export class Organization extends BaseEntity {
  @Column({ length: 160 })
  name!: string;

  @Index({ unique: true })
  @Column({ length: 80 })
  slug!: string;

  @Column({
    type: 'enum',
    enum: OrganizationStatus,
    default: OrganizationStatus.Active,
  })
  status!: OrganizationStatus;

  @Column({
    type: 'enum',
    enum: OrganizationPurgeStatus,
    default: OrganizationPurgeStatus.None,
  })
  purgeStatus!: OrganizationPurgeStatus;

  @Column({ type: 'timestamptz', nullable: true })
  purgeScheduledAt!: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  purgeNextAttemptAt!: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  purgeLastAttemptAt!: Date | null;

  @Column({ type: 'integer', default: 0 })
  purgeAttempts!: number;

  @Column({ type: 'varchar', length: 120, nullable: true })
  purgeFailureCode!: string | null;

  @Column({ type: 'jsonb' })
  settings!: OrganizationSettings;

  @OneToMany(() => User, (user) => user.organization)
  users!: User[];
}
