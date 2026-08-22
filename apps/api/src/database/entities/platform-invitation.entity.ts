import { Column, Entity, Index, ManyToOne } from 'typeorm';
import { BaseEntity } from '../../common/entities/base.entity';
import { PlatformUser } from './platform-user.entity';

@Entity('platform_invitations')
@Index(['userId', 'createdAt'])
export class PlatformInvitation extends BaseEntity {
  @Index()
  @Column('uuid')
  userId!: string;

  @ManyToOne(() => PlatformUser, { onDelete: 'CASCADE' })
  user!: PlatformUser;

  @Column({ type: 'uuid', nullable: true })
  createdByPlatformUserId!: string | null;

  @ManyToOne(() => PlatformUser, { onDelete: 'RESTRICT', nullable: true })
  createdByPlatformUser!: PlatformUser | null;

  @Index({ unique: true })
  @Column({ type: 'varchar', length: 64, select: false })
  tokenDigest!: string;

  @Column({ type: 'timestamptz' })
  expiresAt!: Date;

  @Column({ type: 'timestamptz', nullable: true })
  acceptedAt!: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  revokedAt!: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  lastSentAt!: Date | null;

  @Column({ type: 'integer', default: 0 })
  sendCount!: number;

  @Column({ type: 'uuid', nullable: true })
  latestEmailDeliveryId!: string | null;
}
