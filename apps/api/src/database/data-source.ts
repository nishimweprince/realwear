import { config as loadEnv } from 'dotenv';
import { resolve } from 'path';
import { DataSource } from 'typeorm';
import { ENTITIES } from './entities';

// Match Nest ConfigModule: apps/api/.env first, then the workspace .env.
// `dotenv/config` only reads cwd, so `npm run migration:run` from apps/api
// previously missed the root DATABASE_URL and targeted an empty default database.
loadEnv({ path: resolve(__dirname, '../../.env') });
loadEnv({ path: resolve(__dirname, '../../../../.env') });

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
