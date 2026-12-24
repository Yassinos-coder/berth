CREATE TYPE "UptimeHealth" AS ENUM ('operational', 'degraded', 'outage');

CREATE TABLE "ServiceUptimeCheck" (
  "serviceId" TEXT NOT NULL,
  "at" TIMESTAMP(3) NOT NULL,
  "health" "UptimeHealth" NOT NULL,
  CONSTRAINT "ServiceUptimeCheck_pkey" PRIMARY KEY ("serviceId", "at")
);
CREATE INDEX "ServiceUptimeCheck_at_idx" ON "ServiceUptimeCheck"("at");
ALTER TABLE "ServiceUptimeCheck" ADD CONSTRAINT "ServiceUptimeCheck_serviceId_fkey"
  FOREIGN KEY ("serviceId") REFERENCES "Service"("id") ON DELETE CASCADE ON UPDATE CASCADE;
