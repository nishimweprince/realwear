import {
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToMany,
  ManyToOne,
  OneToMany,
} from 'typeorm';
import { BaseEntity } from '../../common/entities/base.entity';
import { ContactGroup } from './contact-group.entity';
import { Device } from './device.entity';
import { Organization } from './organization.entity';
import { User } from './user.entity';

@Entity('contacts')
@Index(['organizationId', 'linkedUserId'], {
  unique: true,
  where: '"linkedUserId" IS NOT NULL AND "deletedAt" IS NULL',
})
export class Contact extends BaseEntity {
  @Index()
  @Column('uuid')
  organizationId!: string;

  @ManyToOne(() => Organization, { onDelete: 'CASCADE' })
  organization!: Organization;

  @Column({ length: 160 })
  displayName!: string;

  @Column({ type: 'varchar', length: 254, nullable: true })
  email!: string | null;

  @Column({ type: 'varchar', length: 40, nullable: true })
  phone!: string | null;

  @Column({ type: 'varchar', length: 160, nullable: true })
  externalRef!: string | null;

  @Column({ type: 'jsonb', default: {} })
  metadata!: Record<string, unknown>;

  // An explicit identity bridge only. Linking a directory contact to a
  // workspace user never grants credentials, roles, or permissions.
  @Column({ type: 'uuid', nullable: true })
  linkedUserId!: string | null;

  // The explicit partial unique index above makes this one-to-one among active
  // contacts while still allowing a deleted historical contact to retain the
  // old bridge. TypeORM's OneToOne would add an unconditional UNIQUE constraint
  // and prevent relinking after a soft delete.
  @ManyToOne(() => User, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'linkedUserId' })
  linkedUser!: User | null;

  @ManyToMany(() => ContactGroup, (group) => group.members)
  groups!: ContactGroup[];

  @OneToMany(() => Device, (device) => device.contact)
  devices!: Device[];
}
