-- CreateTable
CREATE TABLE "ConfigStack" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "serverId" TEXT NOT NULL,
    "environmentId" TEXT,
    "repo" TEXT,
    "branch" TEXT,
    "path" TEXT NOT NULL DEFAULT 'berth.json',
    "mode" TEXT NOT NULL,
    "lastSha" TEXT,
    "lastError" TEXT,
    "lastAppliedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ConfigStack_pkey" PRIMARY KEY ("id")
);

-- AlterTable
ALTER TABLE "Service" ADD COLUMN "configStackId" TEXT,
ADD COLUMN "configKey" TEXT,
ADD COLUMN "configSnapshot" JSONB,
ADD COLUMN "configOverrides" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- AlterTable
ALTER TABLE "Deployment" ADD COLUMN "configPath" TEXT,
ADD COLUMN "configError" TEXT;

-- CreateIndex
CREATE INDEX "ConfigStack_orgId_idx" ON "ConfigStack"("orgId");

-- CreateIndex
CREATE INDEX "ConfigStack_serverId_idx" ON "ConfigStack"("serverId");

-- CreateIndex
CREATE INDEX "ConfigStack_environmentId_idx" ON "ConfigStack"("environmentId");

-- CreateIndex
CREATE INDEX "ConfigStack_repo_branch_idx" ON "ConfigStack"("repo", "branch");

-- CreateIndex
CREATE INDEX "Service_configStackId_idx" ON "Service"("configStackId");

-- AddForeignKey
ALTER TABLE "ConfigStack" ADD CONSTRAINT "ConfigStack_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConfigStack" ADD CONSTRAINT "ConfigStack_serverId_fkey" FOREIGN KEY ("serverId") REFERENCES "Server"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConfigStack" ADD CONSTRAINT "ConfigStack_environmentId_fkey" FOREIGN KEY ("environmentId") REFERENCES "Environment"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Service" ADD CONSTRAINT "Service_configStackId_fkey" FOREIGN KEY ("configStackId") REFERENCES "ConfigStack"("id") ON DELETE SET NULL ON UPDATE CASCADE;
