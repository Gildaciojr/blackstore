-- Fase 10.8: fotos adicionadas pela administração.
-- Só a tabela "CommunityPhoto" muda; nenhuma foto, arquivo ou registro existente é alterado.
-- Tudo ou nada: uma falha em qualquer linha desfaz a migration inteira.
BEGIN;

CREATE TYPE "CommunityPhotoOrigin" AS ENUM ('CUSTOMER', 'ADMIN');

-- As fotos já existentes recebem a origem CUSTOMER pelo valor padrão.
ALTER TABLE "CommunityPhoto"
    ADD COLUMN "origin" "CommunityPhotoOrigin" NOT NULL DEFAULT 'CUSTOMER',
    ADD COLUMN "instagram" TEXT,
    ADD COLUMN "productId" TEXT,
    -- Confirmação feita pela administração, separada da autorização dada pela cliente.
    ADD COLUMN "adminConsentVersion" TEXT,
    ADD COLUMN "adminConsentAt" TIMESTAMP(3),
    ADD COLUMN "adminConsentBy" TEXT,
    -- Continuam obrigatórios para fotos de clientes, pela regra "origin_check" abaixo.
    ALTER COLUMN "customerId" DROP NOT NULL,
    ALTER COLUMN "orderItemId" DROP NOT NULL,
    ALTER COLUMN "consentVersion" DROP NOT NULL,
    ALTER COLUMN "consentAt" DROP NOT NULL;

-- A regra antiga exigia um item comprado em toda foto publicada.
ALTER TABLE "CommunityPhoto" DROP CONSTRAINT "CommunityPhoto_active_check";
ALTER TABLE "CommunityPhoto"
    ADD CONSTRAINT "CommunityPhoto_origin_check" CHECK (
        (
            "origin" = 'CUSTOMER'
            AND "customerId" IS NOT NULL AND "orderItemId" IS NOT NULL
            AND "consentVersion" IS NOT NULL AND "consentAt" IS NOT NULL
            AND "productId" IS NULL
            AND (
                ("status" IN ('PENDING', 'APPROVED') AND "activeItemId" IS NOT NULL AND "activeItemId" = "orderItemId")
                OR ("status" IN ('REJECTED', 'REMOVED') AND "activeItemId" IS NULL)
            )
        ) OR (
            "origin" = 'ADMIN'
            AND "customerId" IS NULL AND "orderItemId" IS NULL AND "activeItemId" IS NULL
            AND "consentVersion" IS NULL AND "consentAt" IS NULL
            AND "adminConsentAt" IS NOT NULL
            AND "status" IN ('APPROVED', 'REMOVED')
        )
    ),
    ADD CONSTRAINT "CommunityPhoto_adminConsent_check" CHECK (
        ("adminConsentVersion" IS NULL) = ("adminConsentAt" IS NULL)
        AND ("adminConsentBy" IS NULL) = ("adminConsentAt" IS NULL)
    ),
    -- Um Instagram só existe com a confirmação da administração.
    ADD CONSTRAINT "CommunityPhoto_instagram_check" CHECK (
        "instagram" IS NULL
        OR ("adminConsentAt" IS NOT NULL AND "instagram" ~ '^[a-z0-9_]([a-z0-9._]{0,28}[a-z0-9_])?$')
    );

-- Repetir o mesmo envio do painel não cria outra foto.
CREATE UNIQUE INDEX "CommunityPhoto_admin_submissionKey_key"
    ON "CommunityPhoto"("submissionKey") WHERE "origin" = 'ADMIN';
CREATE INDEX "CommunityPhoto_productId_idx" ON "CommunityPhoto"("productId");

-- Se o produto for excluído, a foto continua, sem produto.
ALTER TABLE "CommunityPhoto" ADD CONSTRAINT "CommunityPhoto_productId_fkey"
    FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE SET NULL ON UPDATE CASCADE;

COMMIT;
