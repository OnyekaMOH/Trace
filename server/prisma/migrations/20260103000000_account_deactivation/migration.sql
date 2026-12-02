-- Accounts can be deactivated instead of deleted. A deactivated person cannot sign in.
-- Their name and history stay in place, so past stock records and audit entries still make sense.
ALTER TABLE "User" ADD COLUMN "deactivatedAt" TIMESTAMP(3);
