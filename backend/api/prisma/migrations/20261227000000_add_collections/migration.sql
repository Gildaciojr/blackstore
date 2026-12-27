-- Fase 10.6: coleções comerciais escolhidas pelo administrador.
-- Somente aditiva: duas tabelas novas, nenhuma coluna ou linha existente muda.
CREATE TABLE "Collection" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Collection_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "Collection_slug_key" ON "Collection"("slug");

CREATE TABLE "CollectionProduct" (
    "collectionId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CollectionProduct_pkey" PRIMARY KEY ("collectionId", "productId")
);
CREATE INDEX "CollectionProduct_productId_idx" ON "CollectionProduct"("productId");
ALTER TABLE "CollectionProduct" ADD CONSTRAINT "CollectionProduct_collectionId_fkey"
    FOREIGN KEY ("collectionId") REFERENCES "Collection"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CollectionProduct" ADD CONSTRAINT "CollectionProduct_productId_fkey"
    FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

INSERT INTO "Collection" ("id", "name", "slug", "position") VALUES
    ('conjunto-de-calcas', 'Conjunto de calças', 'conjunto-de-calcas', 1),
    ('conjunto-de-shorts', 'Conjunto de shorts', 'conjunto-de-shorts', 2),
    ('macacao', 'Macacão', 'macacao', 3);
