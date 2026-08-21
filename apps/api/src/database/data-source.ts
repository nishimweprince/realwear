import { config as loadEnv } from 'dotenv';
import { resolve } from 'path';
import { DataSource } from 'typeorm';
import { ENTITIES } from './entities';

// Match Nest ConfigModule: apps/api/.env first, then the workspace .env so
// explicit schema review/sync and seed commands target the configured database.
loadEnv({ path: resolve(__dirname, '../../.env') });
loadEnv({ path: resolve(__dirname, '../../../../.env') });

const databaseUrl =
  process.env.DATABASE_URL ??
  'postgresql://consultation:consultation@localhost:5432/consultation';

export default new DataSource({
  type: 'postgres',
  url: databaseUrl,
  entities: ENTITIES,
  synchronize: false,
  logging: process.env.NODE_ENV === 'development' ? ['error', 'warn'] : false,
});
