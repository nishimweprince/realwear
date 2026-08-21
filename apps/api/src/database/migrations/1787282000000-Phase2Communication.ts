import { MigrationInterface, QueryRunner } from 'typeorm';

export class Phase2Communication1787282000000 implements MigrationInterface {
  name = 'Phase2Communication1787282000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "call_participants" ADD "mediaIdentity" character varying(255)`,
    );
    await queryRunner.query(
      `ALTER TABLE "call_participants" ADD "mediaParticipantSid" character varying(255)`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_call_participant_identity" ON "call_participants" ("mediaIdentity")`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_call_participant_sid" ON "call_participants" ("mediaParticipantSid") WHERE "mediaParticipantSid" IS NOT NULL`,
    );

    await queryRunner.query(
      `CREATE TYPE "public"."call_invitations_status_enum" AS ENUM('invited', 'accepted', 'declined', 'cancelled', 'expired')`,
    );
    await queryRunner.query(
      `CREATE TABLE "call_invitations" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "deletedAt" TIMESTAMP WITH TIME ZONE,
        "organizationId" uuid NOT NULL,
        "callId" uuid NOT NULL,
        "invitedUserId" uuid NOT NULL,
        "status" "public"."call_invitations_status_enum" NOT NULL DEFAULT 'invited',
        "expiresAt" TIMESTAMP WITH TIME ZONE NOT NULL,
        "respondedAt" TIMESTAMP WITH TIME ZONE,
        CONSTRAINT "PK_call_invitations" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_call_invitation_user" UNIQUE ("callId", "invitedUserId"),
        CONSTRAINT "FK_call_invitation_org" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_call_invitation_call" FOREIGN KEY ("callId") REFERENCES "calls"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_call_invitation_user" FOREIGN KEY ("invitedUserId") REFERENCES "users"("id") ON DELETE CASCADE
      )`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_call_invitation_actionable" ON "call_invitations" ("organizationId", "invitedUserId", "status")`,
    );

    await queryRunner.query(
      `CREATE TABLE "media_webhook_events" (
        "id" character varying(255) NOT NULL,
        "organizationId" uuid,
        "callId" uuid,
        "eventType" character varying(80) NOT NULL,
        "outcome" character varying(80) NOT NULL DEFAULT 'processed',
        "receivedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_media_webhook_events" PRIMARY KEY ("id")
      )`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_media_webhook_org" ON "media_webhook_events" ("organizationId")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_media_webhook_call" ON "media_webhook_events" ("callId")`,
    );

    await queryRunner.query(
      `CREATE TYPE "public"."recording_jobs_status_enum" AS ENUM('starting', 'recording', 'ready', 'processing', 'retry', 'completed', 'failed')`,
    );
    await queryRunner.query(
      `CREATE TABLE "recording_jobs" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "deletedAt" TIMESTAMP WITH TIME ZONE,
        "organizationId" uuid NOT NULL,
        "callId" uuid NOT NULL,
        "assetId" uuid NOT NULL,
        "egressId" character varying(255),
        "status" "public"."recording_jobs_status_enum" NOT NULL DEFAULT 'starting',
        "attempts" integer NOT NULL DEFAULT 0,
        "nextAttemptAt" TIMESTAMP WITH TIME ZONE,
        "lastError" character varying(500),
        "completedAt" TIMESTAMP WITH TIME ZONE,
        CONSTRAINT "PK_recording_jobs" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_recording_job_call" UNIQUE ("callId"),
        CONSTRAINT "UQ_recording_job_asset" UNIQUE ("assetId"),
        CONSTRAINT "UQ_recording_job_egress" UNIQUE ("egressId"),
        CONSTRAINT "FK_recording_job_org" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_recording_job_call" FOREIGN KEY ("callId") REFERENCES "calls"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_recording_job_asset" FOREIGN KEY ("assetId") REFERENCES "call_assets"("id") ON DELETE CASCADE
      )`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_recording_job_org" ON "recording_jobs" ("organizationId")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_recording_job_due" ON "recording_jobs" ("status", "nextAttemptAt")`,
    );

    await queryRunner.query(
      `INSERT INTO "permissions" ("key", "resource", "action", "description") VALUES
        ('call.create', 'call', 'create', 'Create call'),
        ('call.join', 'call', 'join', 'Join call'),
        ('call.end', 'call', 'end', 'End call'),
        ('asset.capture', 'asset', 'capture', 'Capture asset')
       ON CONFLICT ("key") DO NOTHING`,
    );
    await queryRunner.query(
      `INSERT INTO "role_permissions" ("roleId", "permissionId")
       SELECT role."id", permission."id"
       FROM "roles" role
       CROSS JOIN "permissions" permission
       WHERE role."name" IN ('OrgAdmin', 'Operator')
         AND role."deletedAt" IS NULL
         AND permission."key" IN ('call.create', 'call.join', 'call.end', 'asset.capture')
       ON CONFLICT DO NOTHING`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DELETE FROM "role_permissions" WHERE "permissionId" IN (SELECT "id" FROM "permissions" WHERE "key" IN ('call.create', 'call.join', 'call.end', 'asset.capture'))`,
    );
    await queryRunner.query(
      `DELETE FROM "permissions" WHERE "key" IN ('call.create', 'call.join', 'call.end', 'asset.capture')`,
    );
    await queryRunner.query(`DROP INDEX "IDX_recording_job_due"`);
    await queryRunner.query(`DROP INDEX "IDX_recording_job_org"`);
    await queryRunner.query(`DROP TABLE "recording_jobs"`);
    await queryRunner.query(`DROP TYPE "public"."recording_jobs_status_enum"`);
    await queryRunner.query(`DROP INDEX "IDX_media_webhook_call"`);
    await queryRunner.query(`DROP INDEX "IDX_media_webhook_org"`);
    await queryRunner.query(`DROP TABLE "media_webhook_events"`);
    await queryRunner.query(`DROP INDEX "IDX_call_invitation_actionable"`);
    await queryRunner.query(`DROP TABLE "call_invitations"`);
    await queryRunner.query(
      `DROP TYPE "public"."call_invitations_status_enum"`,
    );
    await queryRunner.query(`DROP INDEX "IDX_call_participant_sid"`);
    await queryRunner.query(`DROP INDEX "IDX_call_participant_identity"`);
    await queryRunner.query(
      `ALTER TABLE "call_participants" DROP COLUMN "mediaParticipantSid"`,
    );
    await queryRunner.query(
      `ALTER TABLE "call_participants" DROP COLUMN "mediaIdentity"`,
    );
  }
}
