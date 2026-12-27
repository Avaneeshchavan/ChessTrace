ALTER TABLE "User"
  ADD COLUMN "sessionVersion" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "recoveryCodeHash" TEXT,
  ADD COLUMN "recoveryCodeCreatedAt" TIMESTAMP(3);

CREATE TABLE "SecurityRateBucket" (
  "id" TEXT NOT NULL,
  "count" INTEGER NOT NULL,
  "ceiling" INTEGER NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "SecurityRateBucket_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "SecurityRateBucket_expiresAt_idx" ON "SecurityRateBucket"("expiresAt");
