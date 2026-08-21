import { MigrationInterface, QueryRunner } from 'typeorm';

export class InitialSchema1787275185126 implements MigrationInterface {
  name = 'InitialSchema1787275185126';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "permissions" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "key" character varying(120) NOT NULL, "resource" character varying(80) NOT NULL, "action" character varying(40) NOT NULL, "description" character varying NOT NULL, CONSTRAINT "PK_920331560282b8bd21bb02290df" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_017943867ed5ceef9c03edd974" ON "permissions" ("key") `,
    );
    await queryRunner.query(
      `CREATE TABLE "roles" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "deletedAt" TIMESTAMP WITH TIME ZONE, "organizationId" uuid NOT NULL, "name" character varying(80) NOT NULL, "description" character varying NOT NULL DEFAULT '', "isSystem" boolean NOT NULL DEFAULT false, CONSTRAINT "PK_c1433d71a4838793a49dcad46ab" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_0933e1dfb2993d672af1a98f08" ON "roles" ("organizationId") `,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_6652066d74c7d2e01636c74570" ON "roles" ("organizationId", "name") WHERE "deletedAt" IS NULL`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."users_status_enum" AS ENUM('invited', 'active', 'disabled')`,
    );
    await queryRunner.query(
      `CREATE TABLE "users" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "deletedAt" TIMESTAMP WITH TIME ZONE, "organizationId" uuid NOT NULL, "email" character varying(254) NOT NULL, "passwordHash" character varying NOT NULL, "firstName" character varying(80) NOT NULL, "lastName" character varying(80) NOT NULL, "status" "public"."users_status_enum" NOT NULL DEFAULT 'invited', "lastLoginAt" TIMESTAMP WITH TIME ZONE, CONSTRAINT "PK_a3ffb1c0c8416b9fc6f907b7433" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_6296963d1083121b53f4425ce5" ON "users" ("organizationId", "email") WHERE "deletedAt" IS NULL`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."organizations_status_enum" AS ENUM('active', 'suspended')`,
    );
    await queryRunner.query(
      `CREATE TABLE "organizations" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "deletedAt" TIMESTAMP WITH TIME ZONE, "name" character varying(160) NOT NULL, "slug" character varying(80) NOT NULL, "status" "public"."organizations_status_enum" NOT NULL DEFAULT 'active', "settings" jsonb NOT NULL, CONSTRAINT "PK_6b031fcd0863e3f6b44230163f9" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_963693341bd612aa01ddf3a4b6" ON "organizations" ("slug") `,
    );
    await queryRunner.query(
      `CREATE TABLE "audit_logs" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "organizationId" uuid NOT NULL, "actorUserId" uuid, "action" character varying(120) NOT NULL, "targetType" character varying(80) NOT NULL, "targetId" character varying(160), "ip" character varying(80), "userAgent" character varying, "context" jsonb NOT NULL DEFAULT '{}', "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_1bb179d048bbc581caa3b013439" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_2d031e6155834882f54dcd6b4f" ON "audit_logs" ("organizationId") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_e36d23e1e7cf81ea77758bef79" ON "audit_logs" ("actorUserId") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_cee5459245f652b75eb2759b4c" ON "audit_logs" ("action") `,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."call_participants_participanttype_enum" AS ENUM('user', 'device', 'contact')`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."call_participants_role_enum" AS ENUM('host', 'participant', 'observer')`,
    );
    await queryRunner.query(
      `CREATE TABLE "call_participants" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "organizationId" uuid NOT NULL, "callId" uuid NOT NULL, "participantType" "public"."call_participants_participanttype_enum" NOT NULL, "userId" uuid, "deviceId" uuid, "contactId" uuid, "joinedAt" TIMESTAMP WITH TIME ZONE, "leftAt" TIMESTAMP WITH TIME ZONE, "role" "public"."call_participants_role_enum" NOT NULL, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_70fa47f8dcabf5603fee79564dc" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_3fc2e52c37dc38a3a5bffc372d" ON "call_participants" ("organizationId") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_d9346eeef1d547e6d06221bfbf" ON "call_participants" ("callId") `,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."calls_mode_enum" AS ENUM('audio', 'video')`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."calls_recordingmode_enum" AS ENUM('off', 'screenshots', 'full')`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."calls_status_enum" AS ENUM('created', 'ringing', 'active', 'ended', 'failed')`,
    );
    await queryRunner.query(
      `CREATE TABLE "calls" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "deletedAt" TIMESTAMP WITH TIME ZONE, "organizationId" uuid NOT NULL, "initiatedByUserId" uuid, "mode" "public"."calls_mode_enum" NOT NULL, "recordingMode" "public"."calls_recordingmode_enum" NOT NULL DEFAULT 'off', "status" "public"."calls_status_enum" NOT NULL DEFAULT 'created', "roomName" character varying, "startedAt" TIMESTAMP WITH TIME ZONE, "endedAt" TIMESTAMP WITH TIME ZONE, "endReason" character varying, "consentAcknowledged" boolean NOT NULL DEFAULT false, CONSTRAINT "PK_d9171d91f8dd1a649659f1b6a20" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_993736719216a9771e895ec138" ON "calls" ("organizationId") `,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."call_assets_type_enum" AS ENUM('screenshot', 'recording')`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."call_assets_resourcetype_enum" AS ENUM('image', 'video', 'raw')`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."call_assets_status_enum" AS ENUM('pending', 'ready', 'failed', 'deleted')`,
    );
    await queryRunner.query(
      `CREATE TABLE "call_assets" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "organizationId" uuid NOT NULL, "callId" uuid NOT NULL, "type" "public"."call_assets_type_enum" NOT NULL, "provider" character varying NOT NULL DEFAULT 'cloudinary', "providerAssetId" character varying, "publicId" character varying, "resourceType" "public"."call_assets_resourcetype_enum" NOT NULL, "deliveryType" character varying NOT NULL DEFAULT 'authenticated', "version" bigint, "format" character varying(32), "contentType" character varying(120), "sizeBytes" bigint, "capturedByUserId" uuid, "capturedAt" TIMESTAMP WITH TIME ZONE, "status" "public"."call_assets_status_enum" NOT NULL DEFAULT 'pending', "metadata" jsonb NOT NULL DEFAULT '{}', "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_662ea4a5b2dc254919af0864317" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_ba864322aac68f0460400b3f57" ON "call_assets" ("organizationId") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_8a5fb0bd2a218ae96fbec04f6d" ON "call_assets" ("callId") `,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_b251eea0e36a01667cb99d8ec6" ON "call_assets" ("providerAssetId") `,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."devices_type_enum" AS ENUM('realwear', 'web', 'mobile', 'other')`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."devices_status_enum" AS ENUM('unprovisioned', 'online', 'offline')`,
    );
    await queryRunner.query(
      `CREATE TABLE "devices" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "deletedAt" TIMESTAMP WITH TIME ZONE, "organizationId" uuid NOT NULL, "contactId" uuid NOT NULL, "label" character varying(120) NOT NULL, "type" "public"."devices_type_enum" NOT NULL, "identifier" character varying(160) NOT NULL, "status" "public"."devices_status_enum" NOT NULL DEFAULT 'unprovisioned', "lastSeenAt" TIMESTAMP WITH TIME ZONE, "appVersion" character varying(40), CONSTRAINT "PK_b1514758245c12daf43486dd1f0" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_933bbb74c0c0218f9541420f3c" ON "devices" ("organizationId") `,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_4ec8bac1a0f7bf13ef2db89a78" ON "devices" ("organizationId", "identifier") WHERE "deletedAt" IS NULL`,
    );
    await queryRunner.query(
      `CREATE TABLE "contacts" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "deletedAt" TIMESTAMP WITH TIME ZONE, "organizationId" uuid NOT NULL, "displayName" character varying(160) NOT NULL, "email" character varying(254), "phone" character varying(40), "externalRef" character varying(160), "metadata" jsonb NOT NULL DEFAULT '{}', CONSTRAINT "PK_b99cd40cfd66a99f1571f4f72e6" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_17e19c05cb1da4070f68f83c8e" ON "contacts" ("organizationId") `,
    );
    await queryRunner.query(
      `CREATE TABLE "contact_groups" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "deletedAt" TIMESTAMP WITH TIME ZONE, "organizationId" uuid NOT NULL, "name" character varying(120) NOT NULL, "description" character varying NOT NULL DEFAULT '', CONSTRAINT "PK_90a24a920e8e63180026d9821af" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_6a5cafd1e66e2a9262c60b84f7" ON "contact_groups" ("organizationId") `,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_20168d535c7c4fb1a92578dcd6" ON "contact_groups" ("organizationId", "name") WHERE "deletedAt" IS NULL`,
    );
    await queryRunner.query(
      `CREATE TABLE "refresh_sessions" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "userId" uuid NOT NULL, "tokenHash" character varying NOT NULL, "expiresAt" TIMESTAMP WITH TIME ZONE NOT NULL, "revokedAt" TIMESTAMP WITH TIME ZONE, "replacedById" uuid, "ip" character varying(80), "userAgent" character varying, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_9190032f6967b7971dca07d69f3" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_78744bff965517952df6c02da7" ON "refresh_sessions" ("userId") `,
    );
    await queryRunner.query(
      `CREATE TABLE "role_permissions" ("roleId" uuid NOT NULL, "permissionId" uuid NOT NULL, CONSTRAINT "PK_d430a02aad006d8a70f3acd7d03" PRIMARY KEY ("roleId", "permissionId"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_b4599f8b8f548d35850afa2d12" ON "role_permissions" ("roleId") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_06792d0c62ce6b0203c03643cd" ON "role_permissions" ("permissionId") `,
    );
    await queryRunner.query(
      `CREATE TABLE "user_roles" ("userId" uuid NOT NULL, "roleId" uuid NOT NULL, CONSTRAINT "PK_88481b0c4ed9ada47e9fdd67475" PRIMARY KEY ("userId", "roleId"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_472b25323af01488f1f66a06b6" ON "user_roles" ("userId") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_86033897c009fcca8b6505d6be" ON "user_roles" ("roleId") `,
    );
    await queryRunner.query(
      `CREATE TABLE "contact_group_memberships" ("contactGroupId" uuid NOT NULL, "contactId" uuid NOT NULL, CONSTRAINT "PK_9a91e586dd49fe6804f043f482c" PRIMARY KEY ("contactGroupId", "contactId"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_c2eb7475a801c68bd9e5d06832" ON "contact_group_memberships" ("contactGroupId") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_8b595bc3b694cfcb3e2d1ca594" ON "contact_group_memberships" ("contactId") `,
    );
    await queryRunner.query(
      `ALTER TABLE "roles" ADD CONSTRAINT "FK_0933e1dfb2993d672af1a98f08e" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "users" ADD CONSTRAINT "FK_f3d6aea8fcca58182b2e80ce979" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "audit_logs" ADD CONSTRAINT "FK_2d031e6155834882f54dcd6b4f5" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "call_participants" ADD CONSTRAINT "FK_3fc2e52c37dc38a3a5bffc372d0" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "call_participants" ADD CONSTRAINT "FK_d9346eeef1d547e6d06221bfbf6" FOREIGN KEY ("callId") REFERENCES "calls"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "calls" ADD CONSTRAINT "FK_993736719216a9771e895ec138c" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "call_assets" ADD CONSTRAINT "FK_ba864322aac68f0460400b3f57c" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "call_assets" ADD CONSTRAINT "FK_8a5fb0bd2a218ae96fbec04f6d2" FOREIGN KEY ("callId") REFERENCES "calls"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "devices" ADD CONSTRAINT "FK_933bbb74c0c0218f9541420f3cc" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "devices" ADD CONSTRAINT "FK_518ecfbdb55a4cafd5678e550a8" FOREIGN KEY ("contactId") REFERENCES "contacts"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "contacts" ADD CONSTRAINT "FK_17e19c05cb1da4070f68f83c8e4" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "contact_groups" ADD CONSTRAINT "FK_6a5cafd1e66e2a9262c60b84f7b" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "refresh_sessions" ADD CONSTRAINT "FK_78744bff965517952df6c02da76" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "role_permissions" ADD CONSTRAINT "FK_b4599f8b8f548d35850afa2d12c" FOREIGN KEY ("roleId") REFERENCES "roles"("id") ON DELETE CASCADE ON UPDATE CASCADE`,
    );
    await queryRunner.query(
      `ALTER TABLE "role_permissions" ADD CONSTRAINT "FK_06792d0c62ce6b0203c03643cdd" FOREIGN KEY ("permissionId") REFERENCES "permissions"("id") ON DELETE CASCADE ON UPDATE CASCADE`,
    );
    await queryRunner.query(
      `ALTER TABLE "user_roles" ADD CONSTRAINT "FK_472b25323af01488f1f66a06b67" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE`,
    );
    await queryRunner.query(
      `ALTER TABLE "user_roles" ADD CONSTRAINT "FK_86033897c009fcca8b6505d6be2" FOREIGN KEY ("roleId") REFERENCES "roles"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "contact_group_memberships" ADD CONSTRAINT "FK_c2eb7475a801c68bd9e5d068326" FOREIGN KEY ("contactGroupId") REFERENCES "contact_groups"("id") ON DELETE CASCADE ON UPDATE CASCADE`,
    );
    await queryRunner.query(
      `ALTER TABLE "contact_group_memberships" ADD CONSTRAINT "FK_8b595bc3b694cfcb3e2d1ca5944" FOREIGN KEY ("contactId") REFERENCES "contacts"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "contact_group_memberships" DROP CONSTRAINT "FK_8b595bc3b694cfcb3e2d1ca5944"`,
    );
    await queryRunner.query(
      `ALTER TABLE "contact_group_memberships" DROP CONSTRAINT "FK_c2eb7475a801c68bd9e5d068326"`,
    );
    await queryRunner.query(
      `ALTER TABLE "user_roles" DROP CONSTRAINT "FK_86033897c009fcca8b6505d6be2"`,
    );
    await queryRunner.query(
      `ALTER TABLE "user_roles" DROP CONSTRAINT "FK_472b25323af01488f1f66a06b67"`,
    );
    await queryRunner.query(
      `ALTER TABLE "role_permissions" DROP CONSTRAINT "FK_06792d0c62ce6b0203c03643cdd"`,
    );
    await queryRunner.query(
      `ALTER TABLE "role_permissions" DROP CONSTRAINT "FK_b4599f8b8f548d35850afa2d12c"`,
    );
    await queryRunner.query(
      `ALTER TABLE "refresh_sessions" DROP CONSTRAINT "FK_78744bff965517952df6c02da76"`,
    );
    await queryRunner.query(
      `ALTER TABLE "contact_groups" DROP CONSTRAINT "FK_6a5cafd1e66e2a9262c60b84f7b"`,
    );
    await queryRunner.query(
      `ALTER TABLE "contacts" DROP CONSTRAINT "FK_17e19c05cb1da4070f68f83c8e4"`,
    );
    await queryRunner.query(
      `ALTER TABLE "devices" DROP CONSTRAINT "FK_518ecfbdb55a4cafd5678e550a8"`,
    );
    await queryRunner.query(
      `ALTER TABLE "devices" DROP CONSTRAINT "FK_933bbb74c0c0218f9541420f3cc"`,
    );
    await queryRunner.query(
      `ALTER TABLE "call_assets" DROP CONSTRAINT "FK_8a5fb0bd2a218ae96fbec04f6d2"`,
    );
    await queryRunner.query(
      `ALTER TABLE "call_assets" DROP CONSTRAINT "FK_ba864322aac68f0460400b3f57c"`,
    );
    await queryRunner.query(
      `ALTER TABLE "calls" DROP CONSTRAINT "FK_993736719216a9771e895ec138c"`,
    );
    await queryRunner.query(
      `ALTER TABLE "call_participants" DROP CONSTRAINT "FK_d9346eeef1d547e6d06221bfbf6"`,
    );
    await queryRunner.query(
      `ALTER TABLE "call_participants" DROP CONSTRAINT "FK_3fc2e52c37dc38a3a5bffc372d0"`,
    );
    await queryRunner.query(
      `ALTER TABLE "audit_logs" DROP CONSTRAINT "FK_2d031e6155834882f54dcd6b4f5"`,
    );
    await queryRunner.query(
      `ALTER TABLE "users" DROP CONSTRAINT "FK_f3d6aea8fcca58182b2e80ce979"`,
    );
    await queryRunner.query(
      `ALTER TABLE "roles" DROP CONSTRAINT "FK_0933e1dfb2993d672af1a98f08e"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_8b595bc3b694cfcb3e2d1ca594"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_c2eb7475a801c68bd9e5d06832"`,
    );
    await queryRunner.query(`DROP TABLE "contact_group_memberships"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_86033897c009fcca8b6505d6be"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_472b25323af01488f1f66a06b6"`,
    );
    await queryRunner.query(`DROP TABLE "user_roles"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_06792d0c62ce6b0203c03643cd"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_b4599f8b8f548d35850afa2d12"`,
    );
    await queryRunner.query(`DROP TABLE "role_permissions"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_78744bff965517952df6c02da7"`,
    );
    await queryRunner.query(`DROP TABLE "refresh_sessions"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_20168d535c7c4fb1a92578dcd6"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_6a5cafd1e66e2a9262c60b84f7"`,
    );
    await queryRunner.query(`DROP TABLE "contact_groups"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_17e19c05cb1da4070f68f83c8e"`,
    );
    await queryRunner.query(`DROP TABLE "contacts"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_4ec8bac1a0f7bf13ef2db89a78"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_933bbb74c0c0218f9541420f3c"`,
    );
    await queryRunner.query(`DROP TABLE "devices"`);
    await queryRunner.query(`DROP TYPE "public"."devices_status_enum"`);
    await queryRunner.query(`DROP TYPE "public"."devices_type_enum"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_b251eea0e36a01667cb99d8ec6"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_8a5fb0bd2a218ae96fbec04f6d"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_ba864322aac68f0460400b3f57"`,
    );
    await queryRunner.query(`DROP TABLE "call_assets"`);
    await queryRunner.query(`DROP TYPE "public"."call_assets_status_enum"`);
    await queryRunner.query(
      `DROP TYPE "public"."call_assets_resourcetype_enum"`,
    );
    await queryRunner.query(`DROP TYPE "public"."call_assets_type_enum"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_993736719216a9771e895ec138"`,
    );
    await queryRunner.query(`DROP TABLE "calls"`);
    await queryRunner.query(`DROP TYPE "public"."calls_status_enum"`);
    await queryRunner.query(`DROP TYPE "public"."calls_recordingmode_enum"`);
    await queryRunner.query(`DROP TYPE "public"."calls_mode_enum"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_d9346eeef1d547e6d06221bfbf"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_3fc2e52c37dc38a3a5bffc372d"`,
    );
    await queryRunner.query(`DROP TABLE "call_participants"`);
    await queryRunner.query(`DROP TYPE "public"."call_participants_role_enum"`);
    await queryRunner.query(
      `DROP TYPE "public"."call_participants_participanttype_enum"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_cee5459245f652b75eb2759b4c"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_e36d23e1e7cf81ea77758bef79"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_2d031e6155834882f54dcd6b4f"`,
    );
    await queryRunner.query(`DROP TABLE "audit_logs"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_963693341bd612aa01ddf3a4b6"`,
    );
    await queryRunner.query(`DROP TABLE "organizations"`);
    await queryRunner.query(`DROP TYPE "public"."organizations_status_enum"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_6296963d1083121b53f4425ce5"`,
    );
    await queryRunner.query(`DROP TABLE "users"`);
    await queryRunner.query(`DROP TYPE "public"."users_status_enum"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_6652066d74c7d2e01636c74570"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_0933e1dfb2993d672af1a98f08"`,
    );
    await queryRunner.query(`DROP TABLE "roles"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_017943867ed5ceef9c03edd974"`,
    );
    await queryRunner.query(`DROP TABLE "permissions"`);
  }
}
