import { Column, Entity, Index, ManyToOne } from 'typeorm';
import { BaseEntity } from '../../common/entities/base.entity';
import { EmailDeliveryStatus, EmailDeliveryType } from './enums';
import { Organization } from './organization.entity';
import { User } from './user.entity';

@Entity('email_deliveries')
export class EmailDelivery extends BaseEntity {
  @Index()
  @Column({ type: 'uuid', nullable: true })
  organizationId!: string | null;

  @ManyToOne(() => Organization, { onDelete: 'CASCADE', nullable: true })
  organization!: Organization | null;

  @Index()
  @Column({ type: 'uuid', nullable: true })
  userId!: string | null;

  @ManyToOne(() => User, { onDelete: 'SET NULL', nullable: true })
  user!: User | null;

  @Column({ type: 'enum', enum: EmailDeliveryType })
  type!: EmailDeliveryType;

  @Column({ type: 'varchar', length: 254 })
  recipient!: string;

  @Column({ type: 'varchar', length: 24 })
  provider!: 'fake' | 'resend';

  @Column({ type: 'varchar', length: 160, nullable: true })
  providerMessageId!: string | null;

  @Column({ type: 'enum', enum: EmailDeliveryStatus })
  status!: EmailDeliveryStatus;

  @Index({ unique: true })
  @Column({ type: 'varchar', length: 256 })
  idempotencyKey!: string;

  @Column({ type: 'integer', default: 1 })
  attemptCount!: number;

  @Column({ type: 'timestamptz', nullable: true })
  sentAt!: Date | null;

  @Column({ type: 'varchar', length: 120, nullable: true })
  errorCode!: string | null;
}
