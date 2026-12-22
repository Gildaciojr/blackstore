-- Migration aditiva: histórico de tentativas de pagamento.
CREATE TABLE "PaymentAttempt" (
    "id" TEXT NOT NULL,
    "paymentId" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "method" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "amount" DOUBLE PRECISION NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "providerRef" TEXT,
    "providerId" TEXT,
    "qrCode" TEXT,
    "qrCodeText" TEXT,
    "requestedExpiresAt" TIMESTAMP(3),
    "expiresAt" TIMESTAMP(3),
    "reviewReason" TEXT,
    "reviewAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PaymentAttempt_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "PaymentAttempt_idempotencyKey_key" ON "PaymentAttempt"("idempotencyKey");
CREATE UNIQUE INDEX "PaymentAttempt_paymentId_number_key" ON "PaymentAttempt"("paymentId", "number");
CREATE INDEX "PaymentAttempt_providerRef_idx" ON "PaymentAttempt"("providerRef");
CREATE INDEX "PaymentAttempt_providerId_idx" ON "PaymentAttempt"("providerId");
CREATE INDEX "PaymentAttempt_reviewReason_idx" ON "PaymentAttempt"("reviewReason");

ALTER TABLE "PaymentAttempt" ADD CONSTRAINT "PaymentAttempt_paymentId_fkey"
    FOREIGN KEY ("paymentId") REFERENCES "Payment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Cada pagamento existente vira a tentativa 1, com a mesma chave de idempotência usada pelo código atual.
-- "expiresAt" fica nulo de propósito: pedidos antigos nunca são liberados automaticamente.
INSERT INTO "PaymentAttempt" (
    "id", "paymentId", "number", "method", "status", "amount", "idempotencyKey",
    "providerRef", "providerId", "qrCode", "qrCodeText", "createdAt", "updatedAt"
)
SELECT
    gen_random_uuid()::text, "id", 1, "method", "status", "amount",
    encode(sha256(convert_to('blackstore:' || "orderId" || ':' || "method", 'UTF8')), 'hex'),
    "providerRef", "providerId", "qrCode", "qrCodeText", "createdAt", "updatedAt"
FROM "Payment";
