-- AlterTable
ALTER TABLE "StatusPage" ADD COLUMN "locales" TEXT[] DEFAULT ARRAY['en']::TEXT[];
