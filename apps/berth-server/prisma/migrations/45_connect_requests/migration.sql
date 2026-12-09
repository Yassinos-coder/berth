-- CreateEnum
CREATE TYPE "ConnectStatus" AS ENUM ('pending', 'approved', 'denied', 'consumed');

-- CreateTable
CREATE TABLE "ConnectRequest" (
    "id" TEXT NOT NULL,
    "userCodeHash" TEXT NOT NULL,
    "deviceSecretHash" TEXT NOT NULL,
    "clientName" TEXT NOT NULL,
    "requestedScope" "ApiTokenScope" NOT NULL,
    "status" "ConnectStatus" NOT NULL DEFAULT 'pending',
    "orgId" TEXT,
    "userId" TEXT,
    "grantedScope" "ApiTokenScope",
    "grantedDays" INTEGER,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ConnectRequest_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ConnectRequest_userCodeHash_key" ON "ConnectRequest"("userCodeHash");

-- CreateIndex
CREATE UNIQUE INDEX "ConnectRequest_deviceSecretHash_key" ON "ConnectRequest"("deviceSecretHash");

-- CreateIndex
CREATE INDEX "ConnectRequest_expiresAt_idx" ON "ConnectRequest"("expiresAt");
