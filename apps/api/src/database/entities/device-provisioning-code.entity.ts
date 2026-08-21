import { Column, Entity, Index, ManyToOne } from 'typeorm';
import { BaseEntity } from '../../common/entities/base.entity';
import { Device } from './device.entity';
import { Organization } from './organization.entity';
import { User } from './user.entity';

@Entity('device_provisioning_codes')
@Index(['deviceId'], {
  unique: true,
  where: '"consumedAt" IS NULL AND "revokedAt" IS NULL',
})
export class DeviceProvisioningCode extends BaseEntity {
  @Index()
  @Column('uuid')
  organizationId!: string;

  @ManyToOne(() => Organization, { onDelete: 'CASCADE' })
  organization!: Organization;

  @Index()
  @Column('uuid')
  deviceId!: string;

  @ManyToOne(() => Device, { onDelete: 'CASCADE' })
  device!: Device;

  @Column('uuid')
  issuedByUserId!: string;

  @ManyToOne(() => User, { onDelete: 'RESTRICT' })
  issuedByUser!: User;

  @Column({ type: 'varchar', select: false })
  codeHash!: string;

  // Public half of the enrollment token. argon2 hashes are salted and so are
  // not queryable; the selector is the indexed lookup key and tokenHash
  // verifies the secret half.
  @Index({ unique: true })
  @Column({ type: 'varchar', length: 24, nullable: true })
  tokenSelector!: string | null;

  @Column({ type: 'varchar', nullable: true, select: false })
  tokenHash!: string | null;

  @Column({ type: 'timestamptz' })
  expiresAt!: Date;

  @Column({ type: 'integer', default: 0 })
  attemptCount!: number;

  @Column({ type: 'integer', default: 5 })
  attemptLimit!: number;

  @Column({ type: 'timestamptz', nullable: true })
  consumedAt!: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  revokedAt!: Date | null;
}
