-- Fase 10.9: Central de Visitas.
-- Só cria um tipo e duas tabelas. Nenhuma tabela existente é lida, alterada ou referenciada.
-- Tudo ou nada: uma falha em qualquer linha desfaz a migration inteira.
BEGIN;

CREATE TYPE "VisitDevice" AS ENUM ('MOBILE', 'DESKTOP', 'TABLET', 'OTHER');

-- Uma linha por visita (sessão) de um navegador identificado.
CREATE TABLE "VisitSession" (
    "id" SERIAL NOT NULL,
    -- Código aleatório criado pelo navegador. Sem ligação com cliente, pedido, IP ou aparelho.
    "visitorId" UUID NOT NULL,
    "startedAt" TIMESTAMPTZ(3) NOT NULL,
    "lastSeenAt" TIMESTAMPTZ(3) NOT NULL,
    "device" "VisitDevice" NOT NULL,
    "views" INTEGER NOT NULL DEFAULT 0,
    -- Últimos avisos recebidos: um aviso repetido não conta de novo.
    "recentEvents" UUID[] DEFAULT ARRAY[]::UUID[],

    CONSTRAINT "VisitSession_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "VisitSession_period_check" CHECK ("lastSeenAt" >= "startedAt"),
    CONSTRAINT "VisitSession_views_check" CHECK ("views" >= 0)
);

-- Encontrar a visita em andamento de um navegador.
CREATE INDEX "VisitSession_visitorId_startedAt_idx" ON "VisitSession"("visitorId", "startedAt");
-- Consultas por período e limpeza das visitas antigas.
CREATE INDEX "VisitSession_startedAt_idx" ON "VisitSession"("startedAt");

-- Totais por minuto e tipo de aparelho, sem identificar ninguém.
CREATE TABLE "VisitMinute" (
    "minute" TIMESTAMPTZ(0) NOT NULL,
    "device" "VisitDevice" NOT NULL,
    -- Todas as páginas vistas.
    "views" INTEGER NOT NULL DEFAULT 0,
    -- Parte de quem não aceita ou não permite o identificador.
    "anonymousViews" INTEGER NOT NULL DEFAULT 0,
    "anonymousVisits" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "VisitMinute_pkey" PRIMARY KEY ("minute", "device"),
    CONSTRAINT "VisitMinute_counts_check" CHECK (
        "views" >= "anonymousViews" AND "anonymousViews" >= 0 AND "anonymousVisits" >= 0
    )
);

-- Complemento à 22ª migration (20261230000000_add_visits): origem dos acessos.
-- Entra no mesmo arquivo, antes do COMMIT. Só mexe nos objetos novos da própria migration.
CREATE TYPE "VisitSource" AS ENUM ('INSTAGRAM', 'FACEBOOK', 'GOOGLE', 'WHATSAPP', 'TIKTOK', 'DIRECT', 'OTHER');
CREATE TYPE "VisitMedium" AS ENUM ('PAID', 'ORGANIC', 'UNKNOWN');

-- Definidas na abertura da visita e nunca alteradas depois.
ALTER TABLE "VisitSession"
    ADD COLUMN "source" "VisitSource" NOT NULL DEFAULT 'OTHER',
    ADD COLUMN "medium" "VisitMedium" NOT NULL DEFAULT 'UNKNOWN',
    -- Nome da campanha (utm_campaign), só letras minúsculas, números, "_" e "-".
    ADD COLUMN "campaign" VARCHAR(40),
    ADD CONSTRAINT "VisitSession_campaign_check"
        CHECK ("campaign" IS NULL OR "campaign" ~ '^[a-z0-9_-]{1,40}$'),
    -- Limite no próprio banco para os avisos lembrados por visita.
    ADD CONSTRAINT "VisitSession_events_check" CHECK (cardinality("recentEvents") <= 8);

COMMIT;
