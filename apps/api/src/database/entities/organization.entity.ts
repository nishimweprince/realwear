import { Column, Entity, Index, OneToMany } from 'typeorm';
import { BaseEntity } from '../../common/entities/base.entity';
import { OrganizationStatus, RecordingMode } from './enums';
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

  @Column({ type: 'jsonb' })
  settings!: OrganizationSettings;

  @OneToMany(() => User, (user) => user.organization)
  users!: User[];
}
