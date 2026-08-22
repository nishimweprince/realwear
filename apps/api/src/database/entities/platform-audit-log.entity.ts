import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

@Entity('platform_audit_logs')
export class PlatformAuditLog {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Index()
  @Column({ type: 'uuid', nullable: true })
  platformUserId!: string | null;

  @Index()
  @Column({ type: 'uuid', nullable: true })
  organizationId!: string | null;

  @Index()
  @Column({ length: 120 })
  action!: string;

  @Column({ length: 80 })
  targetType!: string;

  @Column({ type: 'varchar', length: 160, nullable: true })
  targetId!: string | null;

  @Column({ type: 'varchar', length: 80, nullable: true })
  ip!: string | null;

  @Column({ type: 'varchar', length: 500, nullable: true })
  userAgent!: string | null;

  @Column({ type: 'jsonb', default: {} })
  context!: Record<string, unknown>;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;
}
