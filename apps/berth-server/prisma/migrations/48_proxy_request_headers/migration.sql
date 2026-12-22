-- AlterTable
ALTER TABLE "ProxyHost" ADD COLUMN "requestHeaders" JSONB NOT NULL DEFAULT '{}';
