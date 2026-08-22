import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

@Entity('platform_permissions')
export class PlatformPermission {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Index({ unique: true })
  @Column({ length: 120 })
  key!: string;

  @Column({ length: 80 })
  resource!: string;

  @Column({ length: 40 })
  action!: string;

  @Column()
  description!: string;
}
