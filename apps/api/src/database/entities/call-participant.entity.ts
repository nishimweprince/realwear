import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { Call } from './call.entity';
import { ParticipantRole, ParticipantType } from './enums';
import { Organization } from './organization.entity';

@Entity('call_participants')
export class CallParticipant {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Index()
  @Column('uuid')
  organizationId!: string;

  @ManyToOne(() => Organization, { onDelete: 'CASCADE' })
  organization!: Organization;

  @Index()
  @Column('uuid')
  callId!: string;

  @ManyToOne(() => Call, (call) => call.participants, { onDelete: 'CASCADE' })
  call!: Call;

  @Column({ type: 'enum', enum: ParticipantType })
  participantType!: ParticipantType;

  @Column({ type: 'uuid', nullable: true })
  userId!: string | null;

  @Column({ type: 'uuid', nullable: true })
  deviceId!: string | null;

  @Column({ type: 'uuid', nullable: true })
  contactId!: string | null;

  @Column({ type: 'varchar', length: 160, nullable: true })
  displayNameSnapshot!: string | null;

  @Column({ type: 'varchar', length: 120, nullable: true })
  endpointLabelSnapshot!: string | null;

  @Index()
  @Column({ type: 'varchar', length: 255, nullable: true })
  mediaIdentity!: string | null;

  @Index({ unique: true })
  @Column({ type: 'varchar', length: 255, nullable: true })
  mediaParticipantSid!: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  joinedAt!: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  leftAt!: Date | null;

  @Column({ type: 'enum', enum: ParticipantRole })
  role!: ParticipantRole;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;
}
