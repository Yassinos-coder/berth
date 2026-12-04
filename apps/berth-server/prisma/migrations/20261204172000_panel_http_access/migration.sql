-- Existing installations retain their setup and recovery HTTP access.
SET lock_timeout = '5s';
ALTER TABLE "Organization" ADD COLUMN "panelHttpEnabled" BOOLEAN NOT NULL DEFAULT true;
