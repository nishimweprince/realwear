import { Column, Entity, Index, ManyToOne } from 'typeorm';
import { BaseEntity } from '../../common/entities/base.entity';
import { Organization } from './organization.entity';
import { User } from './user.entity';
import { PlatformUser } from './platform-user.entity';

@Entity('user_invitations')
@Index(['organizationId', 'userId', 'createdAt'])
export class UserInvitation extends BaseEntity {
  @Index()
  @Column('uuid')
  organizationId!: string;

  @ManyToOne(() => Organization, { onDelete: 'CASCADE' })
  organization!: Organization;

  @Index()
  @Column('uuid')
  userId!: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  user!: User;

  @Column({ type: 'uuid', nullable: true })
  createdByUserId!: string | null;

  @ManyToOne(() => User, { onDelete: 'RESTRICT', nullable: true })
  createdByUser!: User | null;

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
