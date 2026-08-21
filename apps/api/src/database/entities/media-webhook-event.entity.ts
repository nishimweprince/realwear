import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryColumn,
} from 'typeorm';

@Entity('media_webhook_events')
export class MediaWebhookEvent {
  @PrimaryColumn({ type: 'varchar', length: 255 })
  id!: string;

  @Index()
  @Column({ type: 'uuid', nullable: true })
  organizationId!: string | null;

  @Index()
  @Column({ type: 'uuid', nullable: true })
  callId!: string | null;

  @Column({ type: 'varchar', length: 80 })
  eventType!: string;

  @Column({ type: 'varchar', length: 80, default: 'processed' })
  outcome!: string;

  @CreateDateColumn({ type: 'timestamptz' })
  receivedAt!: Date;
}
