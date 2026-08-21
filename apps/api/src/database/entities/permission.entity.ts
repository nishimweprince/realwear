import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

@Entity('permissions')
export class Permission {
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
