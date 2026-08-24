import { Column, Entity, Index, ManyToOne } from 'typeorm';
import { BaseEntity } from '../../common/entities/base.entity';
import { Conversation } from './conversation.entity';
import { Organization } from './organization.entity';
import { User } from './user.entity';

@Entity('conversation_participants')
@Index(['conversationId', 'userId'], {
  unique: true,
  where: '"deletedAt" IS NULL',
})
@Index(['organizationId', 'userId', 'conversationId'])
export class ConversationParticipant extends BaseEntity {
  @Column('uuid')
  organizationId!: string;

  @ManyToOne(() => Organization, { onDelete: 'CASCADE' })
  organization!: Organization;

  @Column('uuid')
  conversationId!: string;

  @ManyToOne(() => Conversation, (conversation) => conversation.participants, {
    onDelete: 'CASCADE',
  })
  conversation!: Conversation;

  @Column('uuid')
  userId!: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  user!: User;

  @Column({ type: 'uuid', nullable: true })
  lastReadMessageId!: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  lastReadAt!: Date | null;
}
