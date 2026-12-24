-- Backups move from "dump straight to S3" to files kept on the server, with copies sent on.
-- Old rows point at plain SQL objects the new format cannot open; the objects stay in their buckets.
DELETE FROM "Backup";

-- DropForeignKey
ALTER TABLE "Backup" DROP CONSTRAINT "Backup_backupTargetId_fkey";

-- DropForeignKey
ALTER TABLE "Backup" DROP CONSTRAINT "Backup_serviceId_fkey";

-- DropForeignKey
ALTER TABLE "BackupTarget" DROP CONSTRAINT "BackupTarget_orgId_fkey";

-- DropIndex
DROP INDEX "Backup_orgId_idx";

-- AlterTable
ALTER TABLE "Backup" DROP COLUMN "backupTargetId",
DROP COLUMN "objectKey",
ADD COLUMN     "copies" JSONB NOT NULL DEFAULT '[]',
ADD COLUMN     "engine" TEXT NOT NULL,
ADD COLUMN     "fileName" TEXT NOT NULL,
ADD COLUMN     "format" TEXT NOT NULL DEFAULT 'native',
ADD COLUMN     "lockedKey" TEXT NOT NULL,
ADD COLUMN     "serverId" TEXT NOT NULL,
ADD COLUMN     "serviceName" TEXT NOT NULL,
ADD COLUMN     "sha256" TEXT,
ADD COLUMN     "subject" TEXT NOT NULL,
ADD COLUMN     "trigger" TEXT NOT NULL,
ADD COLUMN     "verified" BOOLEAN,
ALTER COLUMN "serviceId" DROP NOT NULL,
ALTER COLUMN "sizeBytes" SET NOT NULL,
ALTER COLUMN "sizeBytes" SET DEFAULT 0;


-- CreateTable
CREATE TABLE "BackupKey" (
    "orgId" TEXT NOT NULL,
    "recipient" TEXT NOT NULL,
    "lockedKey" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BackupKey_pkey" PRIMARY KEY ("orgId")
);

-- CreateTable
CREATE TABLE "BackupDestination" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "host" TEXT NOT NULL DEFAULT '',
    "port" INTEGER NOT NULL DEFAULT 22,
    "username" TEXT NOT NULL DEFAULT '',
    "path" TEXT NOT NULL DEFAULT '',
    "publicKey" TEXT NOT NULL DEFAULT '',
    "privateKeyEncrypted" TEXT NOT NULL DEFAULT '',
    "hostKey" TEXT NOT NULL DEFAULT '',
    "endpoint" TEXT NOT NULL DEFAULT '',
    "bucket" TEXT NOT NULL DEFAULT '',
    "accessKeyId" TEXT NOT NULL DEFAULT '',
    "secretAccessKeyEncrypted" TEXT NOT NULL DEFAULT '',
    "testedAt" TIMESTAMP(3),
    "testError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BackupDestination_pkey" PRIMARY KEY ("id")
);

-- Existing S3 targets become S3 destinations, secrets still encrypted.
INSERT INTO "BackupDestination" ("id", "orgId", "name", "kind", "endpoint", "bucket", "accessKeyId", "secretAccessKeyEncrypted", "createdAt")
SELECT "id", "orgId", "name", 's3', "endpoint", "bucket", "accessKeyId", "secretAccessKeyEncrypted", "createdAt" FROM "BackupTarget";

-- DropTable
DROP TABLE "BackupTarget";

-- CreateTable
CREATE TABLE "BackupPolicy" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "serviceId" TEXT,
    "engine" TEXT NOT NULL,
    "port" INTEGER NOT NULL DEFAULT 0,
    "every" TEXT,
    "hour" INTEGER NOT NULL DEFAULT 3,
    "minute" INTEGER NOT NULL DEFAULT 0,
    "weekday" INTEGER NOT NULL DEFAULT 0,
    "keepDaily" INTEGER NOT NULL DEFAULT 7,
    "keepWeekly" INTEGER NOT NULL DEFAULT 4,
    "keepMonthly" INTEGER NOT NULL DEFAULT 3,
    "verify" BOOLEAN NOT NULL DEFAULT true,
    "verifyServerId" TEXT,
    "continuous" BOOLEAN NOT NULL DEFAULT false,
    "destinationIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BackupPolicy_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "BackupDestination_orgId_idx" ON "BackupDestination"("orgId");

-- CreateIndex
CREATE UNIQUE INDEX "BackupPolicy_orgId_subject_key" ON "BackupPolicy"("orgId", "subject");

-- CreateIndex
CREATE INDEX "Backup_orgId_startedAt_idx" ON "Backup"("orgId", "startedAt");

-- CreateIndex
CREATE INDEX "Backup_serverId_idx" ON "Backup"("serverId");

-- AddForeignKey
ALTER TABLE "BackupKey" ADD CONSTRAINT "BackupKey_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BackupDestination" ADD CONSTRAINT "BackupDestination_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BackupPolicy" ADD CONSTRAINT "BackupPolicy_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BackupPolicy" ADD CONSTRAINT "BackupPolicy_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "Service"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Backup" ADD CONSTRAINT "Backup_serverId_fkey" FOREIGN KEY ("serverId") REFERENCES "Server"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Backup" ADD CONSTRAINT "Backup_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "Service"("id") ON DELETE SET NULL ON UPDATE CASCADE;

DO $$
DECLARE
  name TEXT;
BEGIN
  FOREACH name IN ARRAY ARRAY['BackupKey', 'BackupDestination', 'BackupPolicy'] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS berth_live ON %I', name);
    EXECUTE format(
      'CREATE TRIGGER berth_live AFTER INSERT OR UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION berth_notify_live()',
      name
    );
  END LOOP;
END;
$$;
