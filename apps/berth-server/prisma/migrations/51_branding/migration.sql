CREATE TABLE "Branding" (
    "orgId" TEXT NOT NULL,
    "name" TEXT,
    "pageTitle" TEXT,
    "logo" TEXT,
    "favicon" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Branding_pkey" PRIMARY KEY ("orgId")
);

ALTER TABLE "Branding" ADD CONSTRAINT "Branding_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
