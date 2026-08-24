import { Column, Entity, Index, JoinColumn, ManyToOne } from 'typeorm';
import { BaseEntity } from '../../common/entities/base.entity';
import { Conversation } from './conversation.entity';
import { Organization } from './organization.entity';
import { User } from './user.entity';

@Entity('messages')
@Index(['organizationId', 'senderUserId', 'clientMessageId'], { unique: true })
@Index(['conversationId', 'createdAt', 'id'])
export class Message extends BaseEntity {
  @Column('uuid')
  organizationId!: string;

  @ManyToOne(() => Organization, { onDelete: 'CASCADE' })
  organization!: Organization;

  @Column('uuid')
  conversationId!: string;

  @ManyToOne(() => Conversation, (conversation) => conversation.messages, {
    onDelete: 'CASCADE',
  })
  conversation!: Conversation;

  @Column('uuid')
  senderUserId!: string;

  @ManyToOne(() => User, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'senderUserId' })
  sender!: User;

  @Column('uuid')
  clientMessageId!: string;

  @Column({ type: 'varchar', length: 4000 })
  body!: string;
}
