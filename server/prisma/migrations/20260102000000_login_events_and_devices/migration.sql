-- Sign-in history and device details for sessions.

-- Device details on each session (nullable: sessions created before this migration have none).
ALTER TABLE "Session" ADD COLUMN "userAgent" TEXT;
ALTER TABLE "Session" ADD COLUMN "ipAddress" TEXT;

-- Every sign-in attempt. The email is stored as typed, so failed attempts for unknown addresses are kept too.
CREATE TABLE "LoginEvent" (
    "id" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "userId" UUID,
    "succeeded" BOOLEAN NOT NULL,
    "ipAddress" TEXT,
    "userAgent" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LoginEvent_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "LoginEvent_email_createdAt_idx" ON "LoginEvent"("email", "createdAt");
CREATE INDEX "LoginEvent_userId_createdAt_idx" ON "LoginEvent"("userId", "createdAt");

ALTER TABLE "LoginEvent" ADD CONSTRAINT "LoginEvent_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Same protection as the stock ledger and audit trail: sign-in history cannot be edited or deleted.
CREATE TRIGGER "LoginEvent_append_only"
    BEFORE UPDATE OR DELETE ON "LoginEvent"
    FOR EACH ROW EXECUTE FUNCTION tracestock_block_history_change();
