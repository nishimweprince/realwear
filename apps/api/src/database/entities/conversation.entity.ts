import { Column, Entity, Index, ManyToOne, OneToMany } from 'typeorm';
import { BaseEntity } from '../../common/entities/base.entity';
import { Organization } from './organization.entity';
import { User } from './user.entity';
import { ConversationType } from './enums';
import { ConversationParticipant } from './conversation-participant.entity';
import { Message } from './message.entity';

@Entity('conversations')
@Index(['organizationId', 'directKey'], {
  unique: true,
  where: '"directKey" IS NOT NULL AND "deletedAt" IS NULL',
})
@Index(['organizationId', 'lastMessageAt', 'id'])
export class Conversation extends BaseEntity {
  @Column('uuid')
  organizationId!: string;

  @ManyToOne(() => Organization, { onDelete: 'CASCADE' })
  organization!: Organization;

  @Column({ type: 'enum', enum: ConversationType })
  type!: ConversationType;

  @Column({ type: 'varchar', length: 120, nullable: true })
  title!: string | null;

  // A stable, sorted pair of tenant user IDs. It is populated only for direct
  // conversations so the partial unique index prevents duplicate threads.
  @Column({ type: 'varchar', length: 73, nullable: true })
  directKey!: string | null;

  @Column('uuid')
  createdByUserId!: string;

  @ManyToOne(() => User, { onDelete: 'RESTRICT' })
  createdByUser!: User;

  @Column({ type: 'timestamptz', nullable: true })
  lastMessageAt!: Date | null;

  @OneToMany(
    () => ConversationParticipant,
    (participant) => participant.conversation,
  )
  participants!: ConversationParticipant[];

  @OneToMany(() => Message, (message) => message.conversation)
  messages!: Message[];
}
