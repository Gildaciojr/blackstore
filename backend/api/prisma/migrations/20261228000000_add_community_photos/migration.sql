-- Fase 10.7: fotos de clientes com compra verificada.
-- Somente aditiva: três tabelas e um tipo novos, nenhuma coluna ou linha existente muda.
CREATE TYPE "CommunityPhotoStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'REMOVED');

CREATE TABLE "CommunitySettings" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CommunitySettings_pkey" PRIMARY KEY ("id")
);
INSERT INTO "CommunitySettings" ("id") VALUES (1);

CREATE TABLE "CommunityPhoto" (
    "id" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "orderItemId" TEXT NOT NULL,
    "activeItemId" TEXT,
    "submissionKey" UUID NOT NULL,
    "status" "CommunityPhotoStatus" NOT NULL DEFAULT 'PENDING',
    "publicName" TEXT,
    "consentVersion" TEXT NOT NULL,
    "consentAt" TIMESTAMP(3) NOT NULL,
    "consentRevokedAt" TIMESTAMP(3),
    "width" INTEGER NOT NULL,
    "height" INTEGER NOT NULL,
    "featured" BOOLEAN NOT NULL DEFAULT false,
    "position" INTEGER NOT NULL DEFAULT 0,
    "rejectionReason" TEXT,
    "moderationNote" TEXT,
    "moderatedBy" TEXT,
    "moderatedAt" TIMESTAMP(3),
    "publishedAt" TIMESTAMP(3),
    "removedAt" TIMESTAMP(3),
    "removedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "CommunityPhoto_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "CommunityPhoto_active_check" CHECK (
        ("status" IN ('PENDING', 'APPROVED') AND "activeItemId" IS NOT NULL AND "activeItemId" = "orderItemId")
        OR ("status" IN ('REJECTED', 'REMOVED') AND "activeItemId" IS NULL)
    ),
    CONSTRAINT "CommunityPhoto_published_check" CHECK (
        "status" <> 'APPROVED' OR ("publishedAt" IS NOT NULL AND "consentRevokedAt" IS NULL)
    )
);
CREATE UNIQUE INDEX "CommunityPhoto_activeItemId_key" ON "CommunityPhoto"("activeItemId");
CREATE UNIQUE INDEX "CommunityPhoto_customerId_submissionKey_key" ON "CommunityPhoto"("customerId", "submissionKey");
CREATE INDEX "CommunityPhoto_orderItemId_idx" ON "CommunityPhoto"("orderItemId");
CREATE INDEX "CommunityPhoto_status_featured_position_idx" ON "CommunityPhoto"("status", "featured", "position");
CREATE INDEX "CommunityPhoto_status_createdAt_idx" ON "CommunityPhoto"("status", "createdAt");

CREATE TABLE "CommunityPhotoFile" (
    "photoId" TEXT NOT NULL,
    "variant" TEXT NOT NULL,
    "bytes" BYTEA NOT NULL,
    CONSTRAINT "CommunityPhotoFile_pkey" PRIMARY KEY ("photoId", "variant")
);

ALTER TABLE "CommunityPhoto" ADD CONSTRAINT "CommunityPhoto_customerId_fkey"
    FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CommunityPhoto" ADD CONSTRAINT "CommunityPhoto_orderItemId_fkey"
    FOREIGN KEY ("orderItemId") REFERENCES "OrderItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CommunityPhotoFile" ADD CONSTRAINT "CommunityPhotoFile_photoId_fkey"
    FOREIGN KEY ("photoId") REFERENCES "CommunityPhoto"("id") ON DELETE CASCADE ON UPDATE CASCADE;
