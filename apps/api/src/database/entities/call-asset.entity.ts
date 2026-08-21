import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { Call } from './call.entity';
import { AssetResourceType, AssetStatus, AssetType } from './enums';
import { Organization } from './organization.entity';

@Entity('call_assets')
export class CallAsset {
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

  @ManyToOne(() => Call, (call) => call.assets, { onDelete: 'CASCADE' })
  call!: Call;

  @Column({ type: 'enum', enum: AssetType })
  type!: AssetType;

  @Column({ default: 'cloudinary' })
  provider!: 'cloudinary';

  @Index({ unique: true })
  @Column({ type: 'varchar', nullable: true })
  providerAssetId!: string | null;

  @Column({ type: 'varchar', nullable: true })
  publicId!: string | null;

  @Column({ type: 'enum', enum: AssetResourceType })
  resourceType!: AssetResourceType;

  @Column({ default: 'authenticated' })
  deliveryType!: 'authenticated';

  @Column({ type: 'bigint', nullable: true })
  version!: string | null;

  @Column({ type: 'varchar', length: 32, nullable: true })
  format!: string | null;

  @Column({ type: 'varchar', length: 120, nullable: true })
  contentType!: string | null;

  @Column({ type: 'bigint', nullable: true })
  sizeBytes!: string | null;

  @Column({ type: 'uuid', nullable: true })
  capturedByUserId!: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  capturedAt!: Date | null;

  @Column({ type: 'enum', enum: AssetStatus, default: AssetStatus.Pending })
  status!: AssetStatus;

  @Column({ type: 'jsonb', default: {} })
  metadata!: Record<string, unknown>;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt!: Date;
}
