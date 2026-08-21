import { Column, Entity, Index, ManyToOne, OneToMany } from 'typeorm';
import { BaseEntity } from '../../common/entities/base.entity';
import { Call } from './call.entity';
import { CallInvitation } from './call-invitation.entity';
import { Contact } from './contact.entity';
import { CallInviteeStatus } from './enums';
import { Organization } from './organization.entity';
import { User } from './user.entity';

/**
 * The logical person/destination intended to join a consultation. Concrete
 * user/device rings are CallInvitation delivery rows beneath this record.
 */
@Entity('call_invitees')
@Index(['callId', 'identityKey'], { unique: true })
export class CallInvitee extends BaseEntity {
  @Index()
  @Column('uuid')
  organizationId!: string;

  @ManyToOne(() => Organization, { onDelete: 'CASCADE' })
  organization!: Organization;

  @Index()
  @Column('uuid')
  callId!: string;

  @ManyToOne(() => Call, (call) => call.invitees, { onDelete: 'CASCADE' })
  call!: Call;

  @Column({ length: 200 })
  identityKey!: string;

  @Column({ type: 'uuid', nullable: true })
  userId!: string | null;

  @ManyToOne(() => User, { onDelete: 'SET NULL', nullable: true })
  user!: User | null;

  @Column({ type: 'uuid', nullable: true })
  contactId!: string | null;

  @ManyToOne(() => Contact, { onDelete: 'SET NULL', nullable: true })
  contact!: Contact | null;

  @Column({ length: 160 })
  displayNameSnapshot!: string;

  @Column({ type: 'enum', enum: CallInviteeStatus })
  status!: CallInviteeStatus;

  @Column({ type: 'timestamptz' })
  expiresAt!: Date;

  @Column({ type: 'timestamptz', nullable: true })
  respondedAt!: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  joinedAt!: Date | null;

  @OneToMany(() => CallInvitation, (invitation) => invitation.invitee)
  deliveries!: CallInvitation[];
}
