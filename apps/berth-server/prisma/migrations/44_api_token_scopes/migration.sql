-- CreateEnum
CREATE TYPE "ApiTokenScope" AS ENUM ('read', 'deploy', 'full');

-- CreateEnum
CREATE TYPE "ApiTokenKind" AS ENUM ('personal', 'connect', 'oauth');

-- AlterTable: existing tokens keep their current power (full) and count as personal.
ALTER TABLE "ApiToken" ADD COLUMN "scope" "ApiTokenScope" NOT NULL DEFAULT 'full',
ADD COLUMN "kind" "ApiTokenKind" NOT NULL DEFAULT 'personal',
ADD COLUMN "clientName" TEXT;
