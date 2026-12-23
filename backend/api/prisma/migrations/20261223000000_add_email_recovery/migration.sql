-- Fase 09.2: código de recuperação enviado por e-mail. Somente aditiva.
CREATE TABLE "EmailRecoveryChallenge" (
    "emailKey" TEXT NOT NULL,
    "customerId" TEXT,
    "codeHash" TEXT,
    "expiresAt" TIMESTAMP(3),
    "usedAt" TIMESTAMP(3),
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "sentAt" TIMESTAMP(3) NOT NULL,
    "windowStartedAt" TIMESTAMP(3) NOT NULL,
    "sendCount" INTEGER NOT NULL DEFAULT 0,
    "failCount" INTEGER NOT NULL DEFAULT 0,
    "lockedUntil" TIMESTAMP(3),

    CONSTRAINT "EmailRecoveryChallenge_pkey" PRIMARY KEY ("emailKey")
);

CREATE INDEX "EmailRecoveryChallenge_customerId_idx" ON "EmailRecoveryChallenge"("customerId");
CREATE INDEX "EmailRecoveryChallenge_windowStartedAt_idx" ON "EmailRecoveryChallenge"("windowStartedAt");

ALTER TABLE "EmailRecoveryChallenge" ADD CONSTRAINT "EmailRecoveryChallenge_customerId_fkey"
    FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE CASCADE ON UPDATE CASCADE;
