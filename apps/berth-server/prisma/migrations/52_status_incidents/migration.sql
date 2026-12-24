CREATE TYPE "IncidentStatus" AS ENUM ('investigating', 'identified', 'monitoring', 'resolved');
CREATE TYPE "IncidentImpact" AS ENUM ('minor', 'major', 'critical', 'maintenance');

ALTER TABLE "StatusPage"
  ADD COLUMN "serviceNames" JSONB NOT NULL DEFAULT '{}',
  ADD COLUMN "domain" TEXT;
CREATE UNIQUE INDEX "StatusPage_domain_key" ON "StatusPage"("domain");

ALTER TABLE "StatusIncident"
  ADD COLUMN "orgId" TEXT,
  ADD COLUMN "status" "IncidentStatus" NOT NULL DEFAULT 'investigating',
  ADD COLUMN "impact" "IncidentImpact" NOT NULL DEFAULT 'minor',
  ADD COLUMN "serviceIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

UPDATE "StatusIncident" i SET "orgId" = p."orgId" FROM "StatusPage" p WHERE p."id" = i."statusPageId";
UPDATE "StatusIncident" SET "status" = 'resolved' WHERE "resolved";
ALTER TABLE "StatusIncident" ALTER COLUMN "orgId" SET NOT NULL;
CREATE INDEX "StatusIncident_orgId_createdAt_idx" ON "StatusIncident"("orgId", "createdAt");

CREATE TABLE "StatusIncidentUpdate" (
  "id" TEXT NOT NULL,
  "incidentId" TEXT NOT NULL,
  "status" "IncidentStatus" NOT NULL,
  "message" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "StatusIncidentUpdate_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "StatusIncidentUpdate_incidentId_createdAt_idx" ON "StatusIncidentUpdate"("incidentId", "createdAt");
ALTER TABLE "StatusIncidentUpdate" ADD CONSTRAINT "StatusIncidentUpdate_incidentId_fkey"
  FOREIGN KEY ("incidentId") REFERENCES "StatusIncident"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- The message an incident was opened with becomes the first entry of its timeline.
INSERT INTO "StatusIncidentUpdate" ("id", "incidentId", "status", "message", "createdAt")
  SELECT "id" || '-first', "id", "status", "message", "createdAt" FROM "StatusIncident";
ALTER TABLE "StatusIncident" DROP COLUMN "message";

CREATE TABLE "ServiceUptimeDay" (
  "serviceId" TEXT NOT NULL,
  "day" DATE NOT NULL,
  "upMinutes" INTEGER NOT NULL DEFAULT 0,
  "downMinutes" INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT "ServiceUptimeDay_pkey" PRIMARY KEY ("serviceId", "day")
);
CREATE INDEX "ServiceUptimeDay_day_idx" ON "ServiceUptimeDay"("day");
ALTER TABLE "ServiceUptimeDay" ADD CONSTRAINT "ServiceUptimeDay_serviceId_fkey"
  FOREIGN KEY ("serviceId") REFERENCES "Service"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TRIGGER berth_live AFTER INSERT OR UPDATE OR DELETE ON "StatusPage"
  FOR EACH ROW EXECUTE FUNCTION berth_notify_live();
CREATE TRIGGER berth_live AFTER INSERT OR UPDATE OR DELETE ON "StatusIncident"
  FOR EACH ROW EXECUTE FUNCTION berth_notify_live();
