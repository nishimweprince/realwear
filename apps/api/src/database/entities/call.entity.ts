import {
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
} from 'typeorm';
import { BaseEntity } from '../../common/entities/base.entity';
import { CallMode, CallStatus, RecordingMode } from './enums';
import { CallAsset } from './call-asset.entity';
import { CallInvitation } from './call-invitation.entity';
import { CallInvitee } from './call-invitee.entity';
import { CallParticipant } from './call-participant.entity';
import { Device } from './device.entity';
import { Organization } from './organization.entity';

@Entity('calls')
export class Call extends BaseEntity {
  @Index()
  @Column('uuid')
  organizationId!: string;

  @ManyToOne(() => Organization, { onDelete: 'CASCADE' })
  organization!: Organization;

  @Column({ type: 'uuid', nullable: true })
  initiatedByUserId!: string | null;

  @Column({ type: 'uuid', nullable: true })
  initiatedByDeviceId!: string | null;

  @ManyToOne(() => Device, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'initiatedByDeviceId' })
  initiatedByDevice!: Device | null;

  @Column({ type: 'jsonb', default: {} })
  context!: Record<string, unknown>;

  @Column({ type: 'enum', enum: CallMode })
  mode!: CallMode;

  @Column({ type: 'enum', enum: RecordingMode, default: RecordingMode.Off })
  recordingMode!: RecordingMode;

  @Column({ type: 'enum', enum: CallStatus, default: CallStatus.Created })
  status!: CallStatus;

  @Index({ unique: true })
  @Column({ type: 'varchar', nullable: true })
  roomName!: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  startedAt!: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  endedAt!: Date | null;

  @Column({ type: 'varchar', nullable: true })
  endReason!: string | null;

  @Column({ default: false })
  consentAcknowledged!: boolean;

  @OneToMany(() => CallParticipant, (participant) => participant.call)
  participants!: CallParticipant[];

  @OneToMany(() => CallInvitation, (invitation) => invitation.call)
  invitations!: CallInvitation[];

  @OneToMany(() => CallInvitee, (invitee) => invitee.call)
  invitees!: CallInvitee[];

  @OneToMany(() => CallAsset, (asset) => asset.call)
  assets!: CallAsset[];
}
