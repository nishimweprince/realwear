import { Column, Entity, Index, ManyToOne } from 'typeorm';
import { BaseEntity } from '../../common/entities/base.entity';
import { PlatformMfaChallengePurpose } from './enums';
import { PlatformUser } from './platform-user.entity';

@Entity('platform_mfa_challenges')
export class PlatformMfaChallenge extends BaseEntity {
  @Index()
  @Column('uuid')
  userId!: string;

  @ManyToOne(() => PlatformUser, { onDelete: 'CASCADE' })
  user!: PlatformUser;

  @Index({ unique: true })
  @Column({ type: 'varchar', length: 64, select: false })
  tokenDigest!: string;

  @Column({ type: 'enum', enum: PlatformMfaChallengePurpose })
  purpose!: PlatformMfaChallengePurpose;

  @Column({ type: 'timestamptz' })
  expiresAt!: Date;

  @Column({ type: 'timestamptz', nullable: true })
  consumedAt!: Date | null;

  @Column({ type: 'integer', default: 0 })
  failedAttempts!: number;

  @Column({ type: 'varchar', length: 80, nullable: true })
  ip!: string | null;

  @Column({ type: 'varchar', length: 500, nullable: true })
  userAgent!: string | null;
}
