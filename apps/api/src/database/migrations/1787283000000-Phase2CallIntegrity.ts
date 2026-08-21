import { MigrationInterface, QueryRunner } from 'typeorm';

export class Phase2CallIntegrity1787283000000 implements MigrationInterface {
  name = 'Phase2CallIntegrity1787283000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_calls_room_name" ON "calls" ("roomName") WHERE "roomName" IS NOT NULL`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "IDX_calls_room_name"`);
  }
}
