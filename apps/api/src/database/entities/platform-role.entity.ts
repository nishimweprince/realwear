import { Column, Entity, Index, JoinTable, ManyToMany } from 'typeorm';
import { BaseEntity } from '../../common/entities/base.entity';
import { PlatformPermission } from './platform-permission.entity';
import { PlatformUser } from './platform-user.entity';

@Entity('platform_roles')
@Index(['name'], { unique: true, where: '"deletedAt" IS NULL' })
export class PlatformRole extends BaseEntity {
  @Column({ length: 80 })
  name!: string;

  @Column({ default: '' })
  description!: string;

  @Column({ default: false })
  isSystem!: boolean;

  @ManyToMany(() => PlatformPermission, { eager: true })
  @JoinTable({
    name: 'platform_role_permissions',
    joinColumn: { name: 'roleId', referencedColumnName: 'id' },
    inverseJoinColumn: { name: 'permissionId', referencedColumnName: 'id' },
  })
  permissions!: PlatformPermission[];

  @ManyToMany(() => PlatformUser, (user) => user.roles)
  users!: PlatformUser[];
}
