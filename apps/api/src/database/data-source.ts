import 'dotenv/config';
import { DataSource } from 'typeorm';
import { ENTITIES } from './entities';

const databaseUrl =
  process.env.DATABASE_URL ??
  'postgresql://consultation:consultation@localhost:5432/consultation';

export default new DataSource({
  type: 'postgres',
  url: databaseUrl,
  entities: ENTITIES,
  migrations: [__dirname + '/migrations/*{.ts,.js}'],
  synchronize: false,
  logging: process.env.NODE_ENV === 'development' ? ['error', 'warn'] : false,
});
