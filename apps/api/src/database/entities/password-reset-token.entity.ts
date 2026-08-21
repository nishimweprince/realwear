import { Column, Entity, Index, ManyToOne } from 'typeorm';
import { BaseEntity } from '../../common/entities/base.entity';
import { Organization } from './organization.entity';
import { User } from './user.entity';

@Entity('password_reset_tokens')
@Index(['organizationId', 'userId', 'createdAt'])
export class PasswordResetToken extends BaseEntity {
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

  @Index({ unique: true })
  @Column({ type: 'varchar', length: 64, select: false })
  tokenDigest!: string;

  @Column({ type: 'timestamptz' })
  expiresAt!: Date;

  @Column({ type: 'timestamptz', nullable: true })
  consumedAt!: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  revokedAt!: Date | null;

  @Column({ type: 'varchar', length: 80, nullable: true })
  requestedIp!: string | null;

  @Column({ type: 'varchar', length: 500, nullable: true })
  requestedUserAgent!: string | null;
}
