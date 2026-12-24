-- Fase 10: atacado, venda sob encomenda e preço por tamanho.
-- Somente aditiva: nenhuma coluna existente muda e nenhum dado é apagado.
CREATE TYPE "SalesChannel" AS ENUM ('RETAIL', 'WHOLESALE');
CREATE TYPE "OrderChannel" AS ENUM ('RETAIL', 'WHOLESALE', 'MIXED');

ALTER TABLE "Product" ADD COLUMN "active" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "wholesaleEnabled" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "ProductVariant" ADD COLUMN "priceCents" INTEGER,
  ADD COLUMN "active" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "onDemand" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "CartItem" ADD COLUMN "channel" "SalesChannel" NOT NULL DEFAULT 'RETAIL';
ALTER TABLE "Order" ADD COLUMN "channel" "OrderChannel" NOT NULL DEFAULT 'RETAIL',
  ADD COLUMN "preparationMinDays" INTEGER,
  ADD COLUMN "preparationMaxDays" INTEGER,
  ADD COLUMN "paidAt" TIMESTAMP(3);
ALTER TABLE "OrderItem" ADD COLUMN "channel" "SalesChannel" NOT NULL DEFAULT 'RETAIL',
  ADD COLUMN "discountCents" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "allocatedQuantity" INTEGER,
  ADD COLUMN "supplyStatus" TEXT;

CREATE TABLE "CommerceSettings" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "wholesaleMinPieces" INTEGER NOT NULL DEFAULT 6,
    "wholesaleDiscountCents" INTEGER NOT NULL DEFAULT 2500,
    "preparationMinDays" INTEGER NOT NULL DEFAULT 2,
    "preparationMaxDays" INTEGER NOT NULL DEFAULT 3,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "activatedAt" TIMESTAMP(3),
    CONSTRAINT "CommerceSettings_pkey" PRIMARY KEY ("id")
);
INSERT INTO "CommerceSettings" ("id", "updatedAt") VALUES (1, CURRENT_TIMESTAMP);

CREATE TABLE "SupplyEvent" (
    "id" TEXT NOT NULL,
    "orderItemId" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "quantity" INTEGER,
    "note" TEXT,
    "actor" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SupplyEvent_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "SupplyEvent_orderItemId_createdAt_idx" ON "SupplyEvent"("orderItemId", "createdAt");
ALTER TABLE "SupplyEvent" ADD CONSTRAINT "SupplyEvent_orderItemId_fkey"
    FOREIGN KEY ("orderItemId") REFERENCES "OrderItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "CartOperation" (
    "id" UUID NOT NULL,
    "customerId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CartOperation_pkey" PRIMARY KEY ("customerId", "id")
);
ALTER TABLE "CartOperation" ADD CONSTRAINT "CartOperation_customerId_fkey"
    FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Produtos baratos (R$ 29,99 a R$ 34,90) começam fora do atacado; reversível no painel.
UPDATE "Product" SET "wholesaleEnabled" = false WHERE "price" <= 34.90;

-- Completa a grade PP a GG, sem estoque, nos produtos que já vendem por tamanho.
INSERT INTO "ProductVariant" ("id", "productId", "size", "stock", "reservedStock", "onDemand", "updatedAt")
SELECT gen_random_uuid()::text, p."id", s."size", 0, 0, true, CURRENT_TIMESTAMP
FROM "Product" p
CROSS JOIN unnest(enum_range(NULL::"ProductSize")) AS s("size")
WHERE EXISTS (SELECT 1 FROM "ProductVariant" v WHERE v."productId" = p."id")
ON CONFLICT ("productId", "size") DO NOTHING;
