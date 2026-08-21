import { Column, Entity, Index, ManyToOne } from 'typeorm';
import { BaseEntity } from '../../common/entities/base.entity';
import { Call } from './call.entity';
import { CallInvitationStatus } from './enums';
import { Organization } from './organization.entity';
import { User } from './user.entity';

@Entity('call_invitations')
@Index(['callId', 'invitedUserId'], { unique: true })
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

  @Column('uuid')
  invitedUserId!: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  invitedUser!: User;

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
