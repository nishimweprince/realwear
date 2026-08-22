import { Column, Entity, Index, JoinTable, ManyToMany } from 'typeorm';
import { BaseEntity } from '../../common/entities/base.entity';
import { PlatformUserStatus } from './enums';
import { PlatformRole } from './platform-role.entity';

@Entity('platform_users')
@Index(['email'], { unique: true, where: '"deletedAt" IS NULL' })
export class PlatformUser extends BaseEntity {
  @Column({ length: 254 })
  email!: string;

  @Column({ select: false })
  passwordHash!: string;

  @Column({ length: 80 })
  firstName!: string;

  @Column({ length: 80 })
  lastName!: string;

  @Column({
    type: 'enum',
    enum: PlatformUserStatus,
    default: PlatformUserStatus.Invited,
  })
  status!: PlatformUserStatus;

  @Column({ type: 'timestamptz', nullable: true })
  invitationAcceptedAt!: Date | null;

  @Column({ type: 'text', nullable: true, select: false })
  mfaSecretEncrypted!: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  mfaEnrolledAt!: Date | null;

  @Column({ type: 'bigint', nullable: true })
  lastTotpStep!: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  lastLoginAt!: Date | null;

  @Column({ type: 'varchar', length: 240, nullable: true })
  disabledReason!: string | null;

  @Column({ type: 'integer', default: 0 })
  credentialVersion!: number;

  @ManyToMany(() => PlatformRole, (role) => role.users)
  @JoinTable({
    name: 'platform_user_roles',
    joinColumn: { name: 'userId', referencedColumnName: 'id' },
    inverseJoinColumn: { name: 'roleId', referencedColumnName: 'id' },
  })
  roles!: PlatformRole[];
}
