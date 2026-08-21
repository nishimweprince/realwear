import {
  Column,
  Entity,
  Index,
  JoinTable,
  ManyToMany,
  ManyToOne,
} from 'typeorm';
import { BaseEntity } from '../../common/entities/base.entity';
import { Contact } from './contact.entity';
import { Organization } from './organization.entity';

@Entity('contact_groups')
@Index(['organizationId', 'name'], {
  unique: true,
  where: '"deletedAt" IS NULL',
})
export class ContactGroup extends BaseEntity {
  @Index()
  @Column('uuid')
  organizationId!: string;

  @ManyToOne(() => Organization, { onDelete: 'CASCADE' })
  organization!: Organization;

  @Column({ length: 120 })
  name!: string;

  @Column({ default: '' })
  description!: string;

  @ManyToMany(() => Contact, (contact) => contact.groups)
  @JoinTable({
    name: 'contact_group_memberships',
    joinColumn: { name: 'contactGroupId', referencedColumnName: 'id' },
    inverseJoinColumn: { name: 'contactId', referencedColumnName: 'id' },
  })
  members!: Contact[];
}
