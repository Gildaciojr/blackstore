import {
  HttpException,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  DEVICES,
  MAX_CAMPAIGNS,
  originOf,
  OTHER_CAMPAIGNS,
  SOURCES,
  ONLINE_MINUTES,
  REMEMBERED_EVENTS,
  RETENTION_DAYS,
  SESSION_IDLE_MINUTES,
  SESSION_MAX_HOURS,
  STORE_ZONE,
  type Arrival,
  type VisitDevice,
  type VisitSource,
  type VisitRange,
} from './visits.rules';

const DAY_MS = 24 * 60 * 60 * 1000;
/** Conexões que a contagem pode ocupar: as demais ficam sempre livres para a loja. */
const WORKERS = 2;
/** Fila cheia significa um pico anormal: perder contagens é melhor do que atrasar compras. */
const MAX_WAITING = 2_000;

export type Visit = {
  event: string;
  kind: 'view' | 'pulse';
  visitor: string | null;
  entry: boolean;
  arrival: Arrival;
  device: VisitDevice;
  /** Chamada antes de abrir uma visita nova; lança quando a origem passou do limite. */
  admit: () => void;
};

type Totals = { visitors: number; sessions: number; views: number };
type PeriodRow = Totals & { period: string; previous: boolean; from: Date };
type PointRow = Totals & { at: string };
type OriginRow = {
  before: Date;
  previous: boolean | null;
  source: VisitSource | null;
  medium: string | null;
  campaign: string | null;
  sessions: number;
};

const minutes = (value: number) => Prisma.sql`make_interval(mins => ${value}::int)`;
const hours = (value: number) => Prisma.sql`make_interval(hours => ${value}::int)`;

/** Visitas com alguma atividade no período, inclusive as que começaram antes dele. */
const active = (from: Prisma.Sql, to: Prisma.Sql) => Prisma.sql`
  s."startedAt" >= ${from} - ${hours(SESSION_MAX_HOURS)} AND s."startedAt" < ${to}
  AND s."lastSeenAt" >= ${from}`;

/** Os distintos são contados direto no período; somar dias contaria a mesma pessoa várias vezes. */
const totals = (from: Prisma.Sql, to: Prisma.Sql) => Prisma.sql`
  (SELECT count(DISTINCT s."visitorId")::int FROM "VisitSession" s WHERE ${active(from, to)}) AS visitors,
  (SELECT count(*)::int FROM "VisitSession" s
    WHERE s."startedAt" >= ${from} AND s."startedAt" < ${to}) AS sessions,
  (SELECT coalesce(sum(m."views"), 0)::int FROM "VisitMinute" m
    WHERE m."minute" >= ${from} AND m."minute" < ${to}) AS views`;

const RANGE_START: Record<VisitRange, Prisma.Sql> = {
  today: Prisma.sql`date_trunc('day', local)`,
  '7d': Prisma.sql`date_trunc('day', local) - interval '6 days'`,
  '30d': Prisma.sql`date_trunc('day', local) - interval '29 days'`,
  month: Prisma.sql`date_trunc('month', local)`,
  '90d': Prisma.sql`date_trunc('day', local) - interval '89 days'`,
};

/** Quanto voltar para chegar ao período anterior equivalente. */
const RANGE_LENGTH: Record<VisitRange, Prisma.Sql> = {
  today: Prisma.sql`interval '1 day'`,
  '7d': Prisma.sql`interval '7 days'`,
  '30d': Prisma.sql`interval '30 days'`,
  month: Prisma.sql`interval '1 month'`,
  '90d': Prisma.sql`interval '90 days'`,
};

/**
 * Contagem de visitas. Os avisos entram em uma fila curta e são gravados fora da resposta: a
 * loja nunca espera por eles, e uma falha aqui não chega a quem está comprando.
 */
@Injectable()
export class VisitsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(VisitsService.name);
  private readonly waiting: { visit: Visit; now: Date }[] = [];
  private readonly workers = new Set<Promise<void>>();
  /** Avisos sem código de navegador já contados, para reconhecer a repetição. */
  private readonly counted = new Set<string>();
  private timer: NodeJS.Timeout | null = null;
  private lastWarning = 0;
  /** Contagens perdidas desde o último registro: só quantidades, sem dados de quem visitou. */
  private lost = { full: 0, limited: 0, failed: 0 };
  private cause = '';
  private report: NodeJS.Timeout | null = null;
  /** Nomes de campanha já guardados, para limitar quantos existem. */
  private campaigns: Set<string> | null = null;

  constructor(private readonly prisma: PrismaService) {}

  onModuleInit() {
    if (process.env.NODE_ENV === 'test') return;
    const sweep = () =>
      void this.discardOld().catch((error: unknown) =>
        this.logger.warn(`Falha ao apagar visitas antigas: ${this.describe(error)}`),
      );
    sweep();
    this.timer = setInterval(sweep, DAY_MS);
    this.timer.unref();
  }

  async onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
    await this.settled();
    this.reportLost();
  }

  /** O horário é o do servidor, na chegada. */
  enqueue(visit: Visit, now = new Date()) {
    if (this.waiting.length >= MAX_WAITING) {
      this.drop('full');
      return;
    }
    this.waiting.push({ visit, now });
    if (this.workers.size >= WORKERS) return;
    const worker = this.work().finally(() => this.workers.delete(worker));
    this.workers.add(worker);
  }

  /** Espera a fila esvaziar. */
  async settled() {
    while (this.workers.size > 0) await Promise.all(this.workers);
  }

  private async work() {
    for (let next = this.waiting.shift(); next; next = this.waiting.shift()) {
      try {
        await this.record(next.visit, next.now);
      } catch (error) {
        this.drop(error instanceof HttpException ? 'limited' : 'failed', error);
      }
    }
  }

  /** A mensagem do banco pode citar valores; só o nome e o código do erro vão para o registro. */
  private describe(error: unknown) {
    if (!(error instanceof Error)) return 'erro desconhecido';
    const { code } = error as Error & { code?: unknown };
    return typeof code === 'string' ? `${error.name} ${code}` : error.name;
  }

  private drop(reason: 'full' | 'limited' | 'failed', error?: unknown) {
    this.lost[reason] += 1;
    if (error !== undefined && reason === 'failed') this.cause = this.describe(error);
    const wait = this.lastWarning + 60_000 - Date.now();
    if (wait <= 0) this.reportLost();
    else if (!this.report) {
      this.report = setTimeout(() => this.reportLost(), wait);
      this.report.unref();
    }
  }

  /** No máximo um registro por minuto: um banco fora do ar não pode enchê-lo. */
  private reportLost() {
    if (this.report) clearTimeout(this.report);
    this.report = null;
    const { full, limited, failed } = this.lost;
    if (full + limited + failed === 0) return;
    this.lastWarning = Date.now();
    this.logger.warn(
      `Contagens descartadas: fila cheia ${full}, limite por endereço ${limited}, ` +
        `falha de gravação ${failed}${failed ? ` (${this.cause})` : ''}`,
    );
    this.lost = { full: 0, limited: 0, failed: 0 };
  }

  private async record(visit: Visit, now: Date) {
    const { visitor, kind, device } = visit;
    if (visitor === null) {
      if (kind !== 'view' || this.repeated(visit.event)) return;
      await this.count(this.prisma, device, now, true, visit.entry);
      return;
    }
    await this.prisma.$transaction(async (tx) => {
      // Um navegador por vez: duas abas abertas juntas não criam duas visitas.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`visit:${visitor}`}, 0))`;
      const [open] = await tx.$queryRaw<{ id: number; repeated: boolean }[]>`
        SELECT "id", ${visit.event}::uuid = ANY("recentEvents") AS repeated
        FROM "VisitSession"
        WHERE "visitorId" = ${visitor}::uuid
          AND "startedAt" > ${now}::timestamptz - ${hours(SESSION_MAX_HOURS)}
          AND "lastSeenAt" > ${now}::timestamptz - ${minutes(SESSION_IDLE_MINUTES)}
        ORDER BY "startedAt" DESC LIMIT 1`;
      if (open?.repeated) return;

      const views = kind === 'view' ? 1 : 0;
      if (open) {
        // Dois avisos quase simultâneos podem ser gravados fora da ordem de chegada: vale o
        // horário mais antigo, e a origem de quem chegou primeiro.
        const origin = originOf(visit.arrival);
        const earlier = Prisma.sql`${visit.arrival.entry} AND ${now}::timestamptz < "startedAt"`;
        const campaign =
          visit.arrival.entry && origin.campaign
            ? await this.keptCampaign(tx, origin.campaign)
            : null;
        await tx.$executeRaw`
          UPDATE "VisitSession" SET
            "startedAt" = least("startedAt", ${now}::timestamptz),
            "source" = CASE WHEN ${earlier} THEN ${origin.source}::"VisitSource" ELSE "source" END,
            "medium" = CASE WHEN ${earlier} THEN ${origin.medium}::"VisitMedium" ELSE "medium" END,
            "campaign" = CASE WHEN ${earlier} THEN ${campaign} ELSE "campaign" END,
            "lastSeenAt" = greatest("lastSeenAt", ${now}::timestamptz),
            "views" = "views" + ${views}::int,
            "recentEvents" = (ARRAY[${visit.event}::uuid] || "recentEvents")[1:${REMEMBERED_EVENTS}::int]
          WHERE "id" = ${open.id}`;
      } else {
        visit.admit();
        const origin = originOf(visit.arrival);
        const campaign = origin.campaign && (await this.keptCampaign(tx, origin.campaign));
        await tx.$executeRaw`
          INSERT INTO "VisitSession" ("visitorId", "startedAt", "lastSeenAt", "device", "views", "recentEvents",
            "source", "medium", "campaign")
          VALUES (${visitor}::uuid, ${now}::timestamptz, ${now}::timestamptz,
            ${device}::"VisitDevice", ${views}::int, ARRAY[${visit.event}::uuid],
            ${origin.source}::"VisitSource", ${origin.medium}::"VisitMedium", ${campaign})`;
      }
      if (kind === 'view') await this.count(tx, device, now, false, false);
    });
  }

  private async keptCampaign(tx: Prisma.TransactionClient, name: string) {
    if (!this.campaigns) {
      const rows = await tx.$queryRaw<{ campaign: string }[]>`
        SELECT DISTINCT "campaign" FROM "VisitSession" WHERE "campaign" IS NOT NULL`;
      this.campaigns = new Set(rows.map((row) => row.campaign));
    }
    if (this.campaigns.has(name)) return name;
    if (this.campaigns.size >= MAX_CAMPAIGNS) return OTHER_CAMPAIGNS;
    this.campaigns.add(name);
    return name;
  }

  private repeated(event: string) {
    if (this.counted.has(event)) return true;
    if (this.counted.size >= 5_000) this.counted.clear();
    this.counted.add(event);
    return false;
  }

  /** Totais por minuto: somados pelo banco, sem ler antes, para avisos simultâneos não se perderem. */
  private count(
    client: Prisma.TransactionClient,
    device: VisitDevice,
    now: Date,
    anonymous: boolean,
    entry: boolean,
  ) {
    return client.$executeRaw`
      INSERT INTO "VisitMinute" ("minute", "device", "views", "anonymousViews", "anonymousVisits")
      VALUES (date_trunc('minute', ${now}::timestamptz), ${device}::"VisitDevice", 1,
        ${anonymous ? 1 : 0}::int, ${entry ? 1 : 0}::int)
      ON CONFLICT ("minute", "device") DO UPDATE SET
        "views" = "VisitMinute"."views" + 1,
        "anonymousViews" = "VisitMinute"."anonymousViews" + EXCLUDED."anonymousViews",
        "anonymousVisits" = "VisitMinute"."anonymousVisits" + EXCLUDED."anonymousVisits"`;
  }

  async discardOld(now = new Date()) {
    const limit = new Date(now.getTime() - RETENTION_DAYS * DAY_MS);
    await this.prisma
      .$executeRaw`DELETE FROM "VisitSession" WHERE "startedAt" < ${limit}::timestamptz`;
    await this.prisma.$executeRaw`DELETE FROM "VisitMinute" WHERE "minute" < ${limit}::timestamptz`;
    this.campaigns = null;
  }

  /** Quando a contagem começou, ou o registro mais antigo ainda guardado. */
  private async since() {
    const [row] = await this.prisma.$queryRaw<{ since: Date | null }[]>`
      SELECT least((SELECT min("startedAt") FROM "VisitSession"),
                   (SELECT min("minute") FROM "VisitMinute")) AS since`;
    return row?.since ?? null;
  }

  async online(now = new Date()) {
    const [row] = await this.prisma.$queryRaw<{ online: number }[]>`
      SELECT count(DISTINCT "visitorId")::int AS online FROM "VisitSession"
      WHERE "startedAt" > ${now}::timestamptz - ${hours(SESSION_MAX_HOURS)}
          - ${minutes(ONLINE_MINUTES)}
        AND "lastSeenAt" > ${now}::timestamptz - ${minutes(ONLINE_MINUTES)}`;
    return { online: row?.online ?? 0, minutes: ONLINE_MINUTES };
  }

  /**
   * Hoje, semana e mês, com o trecho equivalente do período anterior: às 15h de quarta, a
   * semana é comparada com a anterior até as 15h de quarta. Sem histórico que cubra o trecho
   * inteiro, não há comparação.
   */
  async summary(now = new Date()) {
    const end = Prisma.sql`(p."end" AT TIME ZONE ${STORE_ZONE})`;
    const start = Prisma.sql`(p."start" AT TIME ZONE ${STORE_ZONE})`;
    const [since, rows] = await Promise.all([
      this.since(),
      this.prisma.$queryRaw<PeriodRow[]>`
        WITH clock AS (
          SELECT ${now}::timestamptz AT TIME ZONE ${STORE_ZONE} + interval '1 millisecond' AS local
        ), current AS (
          SELECT unit, date_trunc(unit, local) AS "start", local AS "end",
            date_trunc(unit, local) - ('1 ' || unit)::interval AS before
          FROM clock, (VALUES ('day'), ('week'), ('month')) units(unit)
        ), p AS (
          SELECT unit AS period, false AS previous, "start", "end" FROM current
          UNION ALL
          SELECT unit, true, before, least(before + ("end" - "start"), "start") FROM current
        )
        SELECT p.period, p.previous, ${start} AS "from", ${totals(start, end)} FROM p`,
    ]);

    const pick = (period: string) => {
      const now = rows.find((row) => row.period === period && !row.previous);
      const before = rows.find((row) => row.period === period && row.previous);
      const values = ({ visitors, sessions, views }: Totals): Totals => ({
        visitors,
        sessions,
        views,
      });
      return {
        current: now ? values(now) : { visitors: 0, sessions: 0, views: 0 },
        previous: before && since && since <= before.from ? values(before) : null,
      };
    };
    return { since, day: pick('day'), week: pick('week'), month: pick('month') };
  }

  /**
   * Sessões por origem no período escolhido e no trecho equivalente imediatamente anterior.
   * Sem histórico que cubra o anterior, não há comparação.
   */
  async origins(range: VisitRange, now = new Date()) {
    const [since, rows] = await Promise.all([
      this.since(),
      this.prisma.$queryRaw<OriginRow[]>`
        WITH clock AS (
          SELECT ${now}::timestamptz AT TIME ZONE ${STORE_ZONE} + interval '1 millisecond' AS local
        ), edges AS (
          SELECT ${RANGE_START[range]} AS first, local AS last FROM clock
        ), previous AS (
          SELECT first, last,
            first - ${RANGE_LENGTH[range]} AS before FROM edges
        ), bounds AS (
          SELECT first AT TIME ZONE ${STORE_ZONE} AS "from", last AT TIME ZONE ${STORE_ZONE} AS "to",
            before AT TIME ZONE ${STORE_ZONE} AS "before",
            least(before + (last - first), first) AT TIME ZONE ${STORE_ZONE} AS "until"
          FROM previous
        )
        SELECT b."before", s."startedAt" < b."from" AS previous, s."source"::text AS source,
          s."medium"::text AS medium, s."campaign", count(*)::int AS sessions
        FROM bounds b LEFT JOIN "VisitSession" s
          ON (s."startedAt" >= b."from" AND s."startedAt" < b."to")
          OR (s."startedAt" >= b."before" AND s."startedAt" < b."until")
        GROUP BY 1, 2, 3, 4, 5`,
    ]);
    const comparable = !!since && !!rows[0] && since <= rows[0].before;
    const sum = (match: (row: OriginRow) => boolean, previous = false) =>
      rows
        .filter((row) => row.source !== null && row.previous === previous && match(row))
        .reduce((total, row) => total + row.sessions, 0);
    const names = [...new Set(rows.filter((row) => !row.previous).map((row) => row.campaign))];
    return {
      range,
      since,
      total: sum(() => true),
      previousTotal: comparable ? sum(() => true, true) : null,
      sources: SOURCES.map((source) => ({
        source,
        sessions: sum((row) => row.source === source),
        previous: comparable ? sum((row) => row.source === source, true) : null,
        paid: sum((row) => row.source === source && row.medium === 'PAID'),
        organic: sum((row) => row.source === source && row.medium === 'ORGANIC'),
      })),
      campaigns: names
        .filter((name): name is string => !!name)
        .map((campaign) => ({
          campaign,
          sessions: sum((row) => row.campaign === campaign),
          paid: sum((row) => row.campaign === campaign && row.medium === 'PAID'),
        }))
        .sort((a, b) => b.sessions - a.sessions || a.campaign.localeCompare(b.campaign))
        .slice(0, 10),
    };
  }

  /** Evolução do período. Cada ponto traz a data e a hora da loja, prontas para mostrar. */
  async series(range: VisitRange, now = new Date()) {
    const unit = range === 'today' ? 'hour' : 'day';
    const clock = Prisma.sql`
      clock AS (
        SELECT ${now}::timestamptz AT TIME ZONE ${STORE_ZONE} + interval '1 millisecond' AS local
      ), bounds AS (
        SELECT local, ${RANGE_START[range]} AS first,
          (${RANGE_START[range]}) AT TIME ZONE ${STORE_ZONE} AS "from",
          local AT TIME ZONE ${STORE_ZONE} AS "to"
        FROM clock
      )`;
    const from = Prisma.sql`b."from"`;
    const to = Prisma.sql`b."to"`;
    const slot = (value: Prisma.Sql) =>
      Prisma.sql`date_trunc(${unit}, ${value} AT TIME ZONE ${STORE_ZONE})`;
    const step = unit === 'hour' ? Prisma.sql`interval '1 hour'` : Prisma.sql`interval '1 day'`;

    const [since, points, [total], devices, [anonymous]] = await Promise.all([
      this.since(),
      this.prisma.$queryRaw<PointRow[]>`
        WITH ${clock}, seen AS (
          -- Quem atravessa a virada do dia ou da hora aparece nos dois lados.
          SELECT place, count(DISTINCT s."visitorId")::int AS visitors
          FROM bounds b JOIN "VisitSession" s ON ${active(from, to)}
          CROSS JOIN LATERAL generate_series(
            ${slot(Prisma.sql`greatest(s."startedAt", ${from})`)}, ${slot(Prisma.sql`s."lastSeenAt"`)}, ${step}
          ) AS place
          GROUP BY place
        ), started AS (
          SELECT ${slot(Prisma.sql`s."startedAt"`)} AS place, count(*)::int AS sessions
          FROM bounds b JOIN "VisitSession" s ON s."startedAt" >= ${from} AND s."startedAt" < ${to}
          GROUP BY 1
        ), viewed AS (
          SELECT ${slot(Prisma.sql`m."minute"`)} AS place, sum(m."views")::int AS views
          FROM bounds b JOIN "VisitMinute" m ON m."minute" >= ${from} AND m."minute" < ${to}
          GROUP BY 1
        )
        SELECT to_char(place, 'YYYY-MM-DD"T"HH24:MI') AS at,
          coalesce(visitors, 0) AS visitors, coalesce(sessions, 0) AS sessions,
          coalesce(views, 0) AS views
        FROM bounds b CROSS JOIN LATERAL generate_series(b.first, b.local, ${step}) AS place
        LEFT JOIN seen USING (place) LEFT JOIN started USING (place) LEFT JOIN viewed USING (place)
        ORDER BY place`,
      this.prisma.$queryRaw<Totals[]>`
        WITH ${clock} SELECT ${totals(from, to)} FROM bounds b`,
      this.prisma.$queryRaw<{ device: VisitDevice; sessions: number }[]>`
        WITH ${clock} SELECT s."device"::text AS device, count(*)::int AS sessions
        FROM bounds b JOIN "VisitSession" s ON s."startedAt" >= ${from} AND s."startedAt" < ${to}
        GROUP BY s."device"`,
      this.prisma.$queryRaw<{ visits: number; views: number }[]>`
        WITH ${clock} SELECT coalesce(sum(m."anonymousVisits"), 0)::int AS visits,
          coalesce(sum(m."anonymousViews"), 0)::int AS views
        FROM bounds b JOIN "VisitMinute" m ON m."minute" >= ${from} AND m."minute" < ${to}`,
    ]);

    return {
      range,
      unit,
      since,
      points,
      totals: total,
      devices: DEVICES.map((device) => ({
        device,
        sessions: devices.find((row) => row.device === device)?.sessions ?? 0,
      })),
      /** Sem código do navegador: já somados às visualizações, fora de visitantes e sessões. */
      anonymous,
    };
  }
}
