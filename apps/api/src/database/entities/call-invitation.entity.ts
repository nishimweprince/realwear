import { Check, Column, Entity, Index, ManyToOne } from 'typeorm';
import { BaseEntity } from '../../common/entities/base.entity';
import { Call } from './call.entity';
import { CallInvitationStatus } from './enums';
import { Organization } from './organization.entity';
import { User } from './user.entity';
import { Device } from './device.entity';
import { Contact } from './contact.entity';

@Entity('call_invitations')
@Check(
  'CHK_call_invitations_exactly_one_target',
  '(CASE WHEN "invitedUserId" IS NULL THEN 0 ELSE 1 END + CASE WHEN "invitedDeviceId" IS NULL THEN 0 ELSE 1 END + CASE WHEN "invitedContactId" IS NULL THEN 0 ELSE 1 END) = 1',
)
@Index(['callId', 'invitedUserId'], {
  unique: true,
  where: '"invitedUserId" IS NOT NULL',
})
@Index(['callId', 'invitedDeviceId'], {
  unique: true,
  where: '"invitedDeviceId" IS NOT NULL',
})
@Index(['callId', 'invitedContactId'], {
  unique: true,
  where: '"invitedContactId" IS NOT NULL',
})
@Index(['organizationId', 'invitedUserId', 'status'])
export class CallInvitation extends BaseEntity {
  @Column('uuid')
  organizationId!: string;

  @ManyToOne(() => Organization, { onDelete: 'CASCADE' })
  organization!: Organization;

  @Column('uuid')
  callId!: string;

  @ManyToOne(() => Call, (call) => call.invitations, { onDelete: 'CASCADE' })
  call!: Call;

  @Column({ type: 'uuid', nullable: true })
  invitedUserId!: string | null;

  @ManyToOne(() => User, { onDelete: 'CASCADE', nullable: true })
  invitedUser!: User | null;

  @Column({ type: 'uuid', nullable: true })
  invitedDeviceId!: string | null;

  @ManyToOne(() => Device, { onDelete: 'CASCADE', nullable: true })
  invitedDevice!: Device | null;

  @Column({ type: 'uuid', nullable: true })
  invitedContactId!: string | null;

  @ManyToOne(() => Contact, { onDelete: 'CASCADE', nullable: true })
  invitedContact!: Contact | null;

  @Column({
    type: 'enum',
    enum: CallInvitationStatus,
    default: CallInvitationStatus.Invited,
  })
  status!: CallInvitationStatus;

  @Column({ type: 'timestamptz' })
  expiresAt!: Date;

  @Column({ type: 'timestamptz', nullable: true })
  respondedAt!: Date | null;
}
