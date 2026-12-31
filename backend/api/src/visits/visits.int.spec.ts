/**
 * Central de Visitas com PostgreSQL real. Apaga tabelas: só roda no banco criado por
 * test/support/provision-disposable-db.sh, conferido antes de cada limpeza.
 */
import { randomUUID } from 'crypto';
import { HttpException, ValidationPipe } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { afterAll, beforeAll, beforeEach, describe, expect, it, jest } from '@jest/globals';
import * as jwt from 'jsonwebtoken';
import { Client } from 'pg';
import request from 'supertest';

import { PrismaService } from '../prisma/prisma.service';
import { RateLimiter } from '../security/rate-limiter';
import { applyTrustedProxies } from '../security/trusted-proxies';
import {
  assertDisposableConnection,
  readDisposableTarget,
  type DisposableTarget,
} from '../../test/support/disposable-database';
import { VisitsModule } from './visits.module';
import type { VisitDevice, VisitRange } from './visits.rules';
import { VisitsService, type Visit } from './visits.service';

const suite = process.env.TEST_DATABASE_URL ? describe : describe.skip;

const PHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/22B83 Instagram 357.0';
/** Horário de Brasília (UTC-3). */
const at = (local: string) => new Date(`${local}-03:00`);

suite('Central de visitas com PostgreSQL real', () => {
  const saved = {
    DATABASE_URL: process.env.DATABASE_URL,
    ADMIN_JWT_SECRET: process.env.ADMIN_JWT_SECRET,
  };
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let visits: VisitsService;
  let target: DisposableTarget;

  const server = () => app.getHttpServer();
  const adminToken = () => `Bearer ${jwt.sign({ role: 'admin' }, 'int-admin-secret')}`;

  const see = (visitor: string | null, when: Date, extra: Partial<Visit> = {}) =>
    visits.enqueue(
      {
        event: randomUUID(),
        kind: 'view',
        visitor,
        entry: false,
        arrival: { entry: false },
        device: 'MOBILE',
        admit: () => undefined,
        ...extra,
      },
      when,
    );
  const post = (fields: Record<string, string>, headers: Record<string, string> = {}) =>
    request(server())
      .post('/visits')
      .type('form')
      .set({ Origin: 'https://blackstore.cloud', 'User-Agent': PHONE, ...headers })
      .send(fields);
  const event = (fields: Record<string, string> = {}) => ({
    event: randomUUID(),
    kind: 'view',
    ...fields,
  });
  const sessions = () =>
    prisma.$queryRaw<{ visitorId: string; views: number; device: VisitDevice }[]>`
      SELECT "visitorId"::text, "views", "device"::text FROM "VisitSession" ORDER BY "startedAt"`;
  const today = async (now: Date) => (await visits.summary(now)).day.current;
  const series = async (range: VisitRange, now: Date) => visits.series(range, now);

  beforeAll(async () => {
    target = readDisposableTarget(process.env);
    const client = new Client({ connectionString: target.url });
    await client.connect();
    try {
      await assertDisposableConnection(async (sql) => (await client.query(sql)).rows, target);
    } finally {
      await client.end();
    }
    process.env.DATABASE_URL = target.url;
    process.env.ADMIN_JWT_SECRET = 'int-admin-secret';

    const moduleRef = await Test.createTestingModule({ imports: [VisitsModule] }).compile();
    app = moduleRef.createNestApplication<NestExpressApplication>();
    applyTrustedProxies(app, undefined);
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    await app.listen(0, '127.0.0.1');
    prisma = app.get(PrismaService, { strict: false });
    visits = app.get(VisitsService);
  });

  afterAll(async () => {
    await app?.close();
    await prisma?.$disconnect();
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  beforeEach(async () => {
    await visits.settled();
    await assertDisposableConnection(
      (sql) => prisma.$queryRawUnsafe<Record<string, unknown>[]>(sql),
      target,
    );
    await prisma.$executeRawUnsafe('TRUNCATE "VisitSession", "VisitMinute"');
    // As contagens ficam em memória e passariam de um teste para o outro.
    const limiter = app.select(VisitsModule).get(RateLimiter, { strict: true });
    (limiter as unknown as { windows: Map<string, unknown> }).windows.clear();
  });

  describe('sessões', () => {
    it('10 produtos, catálogo e volta à Home: 1 visitante, 1 sessão, 12 páginas', async () => {
      const ana = randomUUID();
      for (let page = 0; page < 12; page++) see(ana, at(`2026-12-30T10:${10 + page}:00`));
      await visits.settled();
      expect(await today(at('2026-12-30T11:00:00'))).toEqual({
        visitors: 1,
        sessions: 1,
        views: 12,
      });
      see(ana, at('2026-12-30T13:30:00'));
      await visits.settled();
      expect(await today(at('2026-12-30T14:00:00'))).toEqual({
        visitors: 1,
        sessions: 2,
        views: 13,
      });
    });

    it('29 minutos de pausa continuam a visita; 31 iniciam outra', async () => {
      const ana = randomUUID();
      see(ana, at('2026-12-30T10:00:00'));
      see(ana, at('2026-12-30T10:29:00'));
      await visits.settled();
      expect(await sessions()).toHaveLength(1);
      see(ana, at('2026-12-30T11:00:00'));
      await visits.settled();
      expect(await sessions()).toHaveLength(2);
    });

    it('uso contínuo prolonga a visita sem contar páginas', async () => {
      const ana = randomUUID();
      see(ana, at('2026-12-30T10:00:00'));
      see(ana, at('2026-12-30T10:25:00'), { kind: 'pulse' });
      see(ana, at('2026-12-30T10:50:00'));
      await visits.settled();
      expect(await sessions()).toEqual([{ visitorId: ana, views: 2, device: 'MOBILE' }]);
    });

    it('nenhuma visita passa de 24 horas', async () => {
      const ana = randomUUID();
      for (let step = 0; step <= 75; step++) {
        see(ana, new Date(at('2026-12-28T08:00:00').getTime() + step * 20 * 60_000));
      }
      await visits.settled();
      expect(await sessions()).toHaveLength(2);
    });

    it('avisos simultâneos do mesmo navegador criam uma só visita e contam todas as páginas', async () => {
      const visitor = randomUUID();
      await Promise.all(Array.from({ length: 40 }, () => post(event({ visitor })).expect(204)));
      await visits.settled();
      expect(await sessions()).toEqual([{ visitorId: visitor, views: 40, device: 'MOBILE' }]);
      expect((await visits.summary()).day.current.views).toBe(40);
    });

    it('o mesmo aviso repetido conta uma vez, com e sem código do navegador', async () => {
      const known = event({ visitor: randomUUID() });
      const unknown = event({ entry: 'true' });
      await Promise.all(
        [known, known, known, unknown, unknown].map((body) => post(body).expect(204)),
      );
      await visits.settled();
      expect((await visits.summary()).day.current).toEqual({ visitors: 1, sessions: 1, views: 2 });
      expect((await visits.series('today')).anonymous).toEqual({ visits: 1, views: 1 });
    });
  });

  describe('períodos no horário de Brasília', () => {
    it('visita que atravessa a meia-noite: visitante nos dois dias, uma sessão', async () => {
      const ana = randomUUID();
      see(ana, at('2026-12-29T23:50:00'));
      see(ana, at('2026-12-30T00:10:00'));
      await visits.settled();
      const { day } = await visits.summary(at('2026-12-30T00:20:00'));
      expect(day.current).toEqual({ visitors: 1, sessions: 0, views: 1 });
      const { points, totals } = await series('7d', at('2026-12-30T00:20:00'));
      expect(points.slice(-2)).toEqual([
        { at: '2026-12-29T00:00', visitors: 1, sessions: 1, views: 1 },
        { at: '2026-12-30T00:00', visitors: 1, sessions: 0, views: 1 },
      ]);
      expect(totals).toEqual({ visitors: 1, sessions: 1, views: 2 });
    });

    it('avisos gravados fora de ordem não mudam o começo nem a origem da visita', async () => {
      const ana = randomUUID();
      see(ana, at('2026-12-30T00:10:00'));
      await visits.settled();
      see(ana, at('2026-12-29T23:50:00'), { arrival: { entry: true, utmSource: 'ig' } });
      await visits.settled();
      const [row] = await prisma.$queryRaw<{ source: string; startedAt: Date }[]>`
        SELECT "source"::text AS source, "startedAt" FROM "VisitSession"`;
      expect(row).toEqual({ source: 'INSTAGRAM', startedAt: at('2026-12-29T23:50:00') });
    });

    it('21h em Brasília já é o dia seguinte em UTC e continua sendo hoje', async () => {
      see(randomUUID(), at('2026-12-30T21:30:00'));
      see(randomUUID(), at('2026-12-30T00:00:00'));
      see(randomUUID(), at('2026-12-29T23:59:59'));
      await visits.settled();
      expect((await today(at('2026-12-30T22:00:00'))).visitors).toBe(2);
      const { points } = await series('today', at('2026-12-30T22:00:00'));
      expect(points).toHaveLength(23);
      expect(points[21]).toEqual({ at: '2026-12-30T21:00', visitors: 1, sessions: 1, views: 1 });
    });

    it('a semana começa na segunda e o mês no dia 1', async () => {
      see(randomUUID(), at('2026-12-27T23:59:00')); // domingo
      see(randomUUID(), at('2026-12-28T00:00:00')); // segunda
      see(randomUUID(), at('2026-12-01T00:00:00'));
      see(randomUUID(), at('2026-11-30T23:59:00'));
      await visits.settled();
      const summary = await visits.summary(at('2026-12-30T12:00:00'));
      expect(summary.week.current.visitors).toBe(1);
      expect(summary.month.current.visitors).toBe(3);
    });

    it('a mesma pessoa em vários dias é uma na semana e no mês', async () => {
      const ana = randomUUID();
      for (const day of ['28', '29', '30']) see(ana, at(`2026-12-${day}T10:00:00`));
      see(randomUUID(), at('2026-12-29T10:00:00'));
      await visits.settled();
      const summary = await visits.summary(at('2026-12-30T12:00:00'));
      expect(summary.week.current).toEqual({ visitors: 2, sessions: 4, views: 4 });
      const { points, totals } = await series('7d', at('2026-12-30T12:00:00'));
      expect(points.reduce((sum, { visitors }) => sum + visitors, 0)).toBe(4);
      expect(totals?.visitors).toBe(2);
    });

    it('compara só até o mesmo ponto do período anterior', async () => {
      see(randomUUID(), at('2026-10-20T10:00:00'));
      see(randomUUID(), at('2026-12-29T09:00:00'));
      see(randomUUID(), at('2026-12-29T18:00:00')); // depois do horário atual
      see(randomUUID(), at('2026-12-30T09:00:00'));
      see(randomUUID(), at('2026-12-23T09:00:00')); // quarta anterior, antes das 12h
      see(randomUUID(), at('2026-12-23T15:00:00')); // depois das 12h
      await visits.settled();
      const summary = await visits.summary(at('2026-12-30T12:00:00'));
      expect(summary.day.previous?.visitors).toBe(1);
      expect(summary.week.previous?.visitors).toBe(1);
      expect(summary.month.previous?.visitors).toBe(0);
    });

    it('mês mais longo que o anterior não invade o mês atual', async () => {
      see(randomUUID(), at('2026-01-10T10:00:00'));
      see(randomUUID(), at('2026-02-28T23:00:00'));
      see(randomUUID(), at('2026-03-01T01:00:00'));
      await visits.settled();
      const { month } = await visits.summary(at('2026-03-31T12:00:00'));
      expect(month.previous?.visitors).toBe(1);
      expect(month.current.visitors).toBe(1);
    });

    it('sem histórico que cubra o trecho inteiro, não há comparação', async () => {
      see(randomUUID(), at('2026-12-29T10:00:00'));
      see(randomUUID(), at('2026-12-30T10:00:00'));
      await visits.settled();
      const summary = await visits.summary(at('2026-12-30T12:00:00'));
      expect([summary.day, summary.week, summary.month].map(({ previous }) => previous)).toEqual([
        null,
        null,
        null,
      ]);
      expect((await visits.summary(at('2026-12-31T12:00:00'))).day.previous?.visitors).toBe(1);
    });

    it.each([
      ['today', 13],
      ['7d', 7],
      ['30d', 30],
      ['month', 30],
      ['90d', 90],
    ] as const)('%s traz todos os pontos, inclusive os vazios', async (range, length) => {
      const { points } = await series(range, at('2026-12-30T12:00:00'));
      expect(points).toHaveLength(length);
      expect(points.every(({ visitors }) => visitors === 0)).toBe(true);
    });
  });

  it('online agora: navegadores distintos nos últimos 5 minutos', async () => {
    const ana = randomUUID();
    see(ana, at('2026-12-30T10:00:00'));
    see(ana, at('2026-12-30T10:40:00'));
    see(randomUUID(), at('2026-12-30T10:38:00'));
    see(randomUUID(), at('2026-12-30T10:30:00'));
    await visits.settled();
    expect((await visits.online(at('2026-12-30T10:42:00'))).online).toBe(2);
  });

  it('sem código do navegador entra só nas visualizações', async () => {
    await post(event({ entry: 'true' })).expect(204);
    await post(event()).expect(204);
    await post(event({ kind: 'pulse' })).expect(204);
    await visits.settled();
    expect(await sessions()).toEqual([]);
    expect((await visits.summary()).day.current).toEqual({ visitors: 0, sessions: 0, views: 2 });
    const { anonymous } = await visits.series('today');
    expect(anonymous).toEqual({ visits: 1, views: 2 });
  });

  it('separa os aparelhos por sessão', async () => {
    for (const device of ['MOBILE', 'MOBILE', 'DESKTOP', 'TABLET'] as const) {
      see(randomUUID(), at('2026-12-30T10:00:00'), { device });
    }
    await visits.settled();
    expect((await series('today', at('2026-12-30T12:00:00'))).devices).toEqual([
      { device: 'MOBILE', sessions: 2 },
      { device: 'DESKTOP', sessions: 1 },
      { device: 'TABLET', sessions: 1 },
      { device: 'OTHER', sessions: 0 },
    ]);
  });

  it('apaga o que passa de 100 dias e mantém o restante', async () => {
    const now = at('2026-12-30T12:00:00');
    const ago = (days: number) => new Date(now.getTime() - days * 86_400_000);
    see(randomUUID(), ago(101));
    see(randomUUID(), ago(99));
    await visits.settled();
    await visits.discardOld(now);
    expect(await sessions()).toHaveLength(1);
    expect((await visits.summary(now)).since).toEqual(ago(99));
  });

  describe('origem dos acessos', () => {
    const now = at('2026-12-30T15:00:00');
    const stored = () =>
      prisma.$queryRaw<{ source: string; medium: string; campaign: string | null }[]>`
        SELECT "source"::text AS source, "medium"::text AS medium, "campaign"
        FROM "VisitSession" ORDER BY "startedAt"`;
    const count = async (range: VisitRange) => {
      const result = await visits.origins(range, now);
      return {
        ...result,
        by: Object.fromEntries(result.sources.map((row) => [row.source, row.sessions])),
      };
    };
    const arrive = (when: string, arrival: Partial<Visit['arrival']>, visitor = randomUUID()) =>
      see(visitor, at(when), { arrival: { entry: true, ...arrival } });

    it('guarda a origem de chegada e a navegação interna não a troca', async () => {
      const visitor = randomUUID();
      arrive(
        '2026-12-30T10:00:00',
        { utmSource: 'ig', utmMedium: 'cpc', utmCampaign: 'Verão 2027' },
        visitor,
      );
      await visits.settled();
      see(visitor, at('2026-12-30T10:05:00'));
      arrive('2026-12-30T10:06:00', { referrer: 'www.google.com' }, visitor);
      await visits.settled();
      expect(await stored()).toEqual([
        { source: 'INSTAGRAM', medium: 'PAID', campaign: 'verao_2027' },
      ]);
    });

    it('soma por origem e compara com o mesmo trecho anterior', async () => {
      arrive('2026-12-01T09:00:00', {});
      arrive('2026-12-29T09:00:00', { referrer: 'l.instagram.com' });
      arrive('2026-12-29T23:00:00', { referrer: 'l.instagram.com' });
      arrive('2026-12-30T09:00:00', { referrer: 'l.instagram.com' });
      arrive('2026-12-30T09:30:00', { click: 'google' });
      arrive('2026-12-30T10:00:00', {});
      see(randomUUID(), at('2026-12-30T11:00:00'));
      await visits.settled();
      const result = await count('today');
      expect(result.by).toMatchObject({ INSTAGRAM: 1, GOOGLE: 1, DIRECT: 1, OTHER: 1 });
      expect(result.total).toBe(4);
      // Ontem até as 15h: só a das 9h.
      expect(result.previousTotal).toBe(1);
      expect(result.sources.find((row) => row.source === 'GOOGLE')?.paid).toBe(1);
    });

    it('sem histórico não compara, e sem acessos devolve tudo zerado', async () => {
      expect((await count('7d')).total).toBe(0);
      expect((await count('7d')).previousTotal).toBeNull();
      arrive('2026-12-30T09:00:00', {});
      await visits.settled();
      expect((await count('90d')).previousTotal).toBeNull();
      expect((await count('month')).total).toBe(1);
    });

    it('limita a quantidade de campanhas distintas', async () => {
      for (let index = 0; index < 205; index++) {
        arrive('2026-12-30T09:00:00', { utmCampaign: `c-${index}` });
      }
      await visits.settled();
      const names = new Set((await stored()).map((row) => row.campaign));
      expect(names.size).toBeLessThanOrEqual(201);
      expect(names.has('outras')).toBe(true);
      expect((await count('today')).campaigns).toHaveLength(10);
    });

    it('a coleta pública aceita as marcas e descarta dado pessoal', async () => {
      await post(
        event({
          visitor: randomUUID(),
          entry: 'true',
          source: 'facebook',
          medium: 'paid_social',
          campaign: 'maria@exemplo.com',
        }),
      ).expect(204);
      await visits.settled();
      expect(await stored()).toEqual([{ source: 'FACEBOOK', medium: 'PAID', campaign: null }]);
      await post(event({ ad: 'fbclid' })).expect(400);
      await post(event({ ref: 'a'.repeat(101) })).expect(400);
    });

    it('o banco recusa campanha fora do formato e mais de 8 avisos', async () => {
      const insert = (campaign: string, events: number) =>
        prisma.$executeRawUnsafe(`INSERT INTO "VisitSession"
          ("visitorId", "startedAt", "lastSeenAt", "device", "campaign", "recentEvents")
          VALUES (gen_random_uuid(), now(), now(), 'MOBILE', '${campaign}',
            array_fill(gen_random_uuid(), ARRAY[${events}]))`);
      await expect(insert('Com Espaço', 1)).rejects.toThrow();
      await expect(insert('ok', 9)).rejects.toThrow();
      await expect(insert('ok', 8)).resolves.toBe(1);
    });
  });

  describe('descartes', () => {
    const logger = () =>
      visits as unknown as { logger: { warn: (message: string) => void }; lastWarning: number };

    it('registra só quantidades quando a fila enche, o limite barra ou a gravação falha', async () => {
      logger().lastWarning = 0;
      const warn = jest.spyOn(logger().logger, 'warn').mockImplementation(() => undefined);
      const visitor = randomUUID();
      see(visitor, new Date(), {
        admit: () => {
          throw new HttpException('x', 429);
        },
      });
      await visits.settled();
      for (let index = 0; index < 2_003; index++) see(null, new Date());
      see(randomUUID(), new Date(), { device: 'INVALIDO' as VisitDevice });
      await visits.settled();
      await visits.onModuleDestroy();
      const text = warn.mock.calls.map(([message]) => message).join('\n');
      expect(warn).toHaveBeenCalledTimes(2);
      expect(text).toContain('limite por endereço 1,');
      expect(text).toMatch(/fila cheia [1-9]/);
      expect(text).not.toContain(visitor);
      expect(text).not.toContain('INVALIDO');
      warn.mockRestore();
    });
  });

  describe('coleta pública', () => {
    it.each([
      ['horário', { now: '2020-01-01' }],
      ['total', { views: '999' }],
      ['endereço da página', { path: '/reset-password?token=x' }],
      ['código de navegador inválido', { visitor: "' OR 1=1" }],
      ['aviso sem código', { event: '' }],
      ['tipo desconhecido', { kind: 'buy' }],
    ])('recusa %s', async (_, extra) => {
      await post(event({ visitor: randomUUID(), ...extra })).expect(400);
      await visits.settled();
      expect(await sessions()).toEqual([]);
    });

    it('sem origem é recusado; robôs não contam', async () => {
      await request(server())
        .post('/visits')
        .type('form')
        .set('User-Agent', PHONE)
        .send(event())
        .expect(403);
      await post(event({ visitor: randomUUID() }), { 'User-Agent': 'Googlebot/2.1' }).expect(204);
      await visits.settled();
      expect((await visits.summary()).day.current.views).toBe(0);
    });

    it('limita os avisos por endereço', async () => {
      const answers = await Promise.all(
        Array.from({ length: 320 }, () => post(event({ visitor: randomUUID() }))),
      );
      expect(answers.filter(({ status }) => status === 429)).toHaveLength(20);
      await visits.settled();
    });

    it('nada além do previsto é guardado', async () => {
      const columns = await prisma.$queryRaw<{ name: string }[]>`
        SELECT table_name || '.' || column_name AS name FROM information_schema.columns
        WHERE table_name IN ('VisitSession', 'VisitMinute') ORDER BY table_name, ordinal_position`;
      expect(columns.map(({ name }) => name)).toEqual([
        'VisitMinute.minute',
        'VisitMinute.device',
        'VisitMinute.views',
        'VisitMinute.anonymousViews',
        'VisitMinute.anonymousVisits',
        'VisitSession.id',
        'VisitSession.visitorId',
        'VisitSession.startedAt',
        'VisitSession.lastSeenAt',
        'VisitSession.device',
        'VisitSession.views',
        'VisitSession.recentEvents',
        'VisitSession.source',
        'VisitSession.medium',
        'VisitSession.campaign',
      ]);
    });
  });

  it('as métricas exigem a sessão do painel', async () => {
    const customer = `Bearer ${jwt.sign({ userId: 'x', v: 0 }, 'int-admin-secret')}`;
    for (const path of ['', '/online', '/series?range=7d', '/origins?range=7d']) {
      await request(server()).get(`/admin/visits${path}`).expect(401);
      await request(server())
        .get(`/admin/visits${path}`)
        .set('Authorization', customer)
        .expect(401);
      await request(server())
        .get(`/admin/visits${path}`)
        .set('Authorization', adminToken())
        .expect(200);
    }
    await request(server())
      .get('/admin/visits/series?range=5y')
      .set('Authorization', adminToken())
      .expect(400);
  });
});
