ALTER TABLE "Service" ADD COLUMN "serverSettings" TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "Service" ADD COLUMN "initScriptsEncrypted" TEXT;
