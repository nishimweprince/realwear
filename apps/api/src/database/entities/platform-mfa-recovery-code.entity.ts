import { Column, Entity, Index, ManyToOne } from 'typeorm';
import { BaseEntity } from '../../common/entities/base.entity';
import { PlatformUser } from './platform-user.entity';

@Entity('platform_mfa_recovery_codes')
export class PlatformMfaRecoveryCode extends BaseEntity {
  @Index()
  @Column('uuid')
  userId!: string;

  @ManyToOne(() => PlatformUser, { onDelete: 'CASCADE' })
  user!: PlatformUser;

  @Column({ select: false })
  codeHash!: string;

  @Column({ type: 'timestamptz', nullable: true })
  usedAt!: Date | null;
}
