import { Column, Entity, Index, ManyToOne } from 'typeorm';
import { BaseEntity } from '../../common/entities/base.entity';
import { CallAsset } from './call-asset.entity';
import { Call } from './call.entity';
import { RecordingJobStatus } from './enums';
import { Organization } from './organization.entity';

@Entity('recording_jobs')
@Index(['callId'], { unique: true })
@Index(['assetId'], { unique: true })
export class RecordingJob extends BaseEntity {
  @Index()
  @Column('uuid')
  organizationId!: string;

  @ManyToOne(() => Organization, { onDelete: 'CASCADE' })
  organization!: Organization;

  @Column('uuid')
  callId!: string;

  @ManyToOne(() => Call, { onDelete: 'CASCADE' })
  call!: Call;

  @Column('uuid')
  assetId!: string;

  @ManyToOne(() => CallAsset, { onDelete: 'CASCADE' })
  asset!: CallAsset;

  @Index({ unique: true })
  @Column({ type: 'varchar', length: 255, nullable: true })
  egressId!: string | null;

  @Column({
    type: 'enum',
    enum: RecordingJobStatus,
    default: RecordingJobStatus.Starting,
  })
  status!: RecordingJobStatus;

  @Column({ type: 'integer', default: 0 })
  attempts!: number;

  @Column({ type: 'timestamptz', nullable: true })
  nextAttemptAt!: Date | null;

  @Column({ type: 'varchar', length: 500, nullable: true })
  lastError!: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  completedAt!: Date | null;
}
