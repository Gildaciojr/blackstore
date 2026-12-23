/**
 * Fase 09 com PostgreSQL real: recuperação de senha, pedidos, logística e avaliações.
 * Apaga tabelas: só roda no banco criado por test/support/provision-disposable-db.sh.
 */
import { ValidationPipe } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { afterAll, beforeAll, beforeEach, describe, expect, it, jest } from '@jest/globals';
import * as bcrypt from 'bcrypt';
import { randomUUID } from 'crypto';
import * as jwt from 'jsonwebtoken';
import { Client } from 'pg';
import request from 'supertest';

import { AdminModule } from '../admin/admin.module';
import { CustomerModule } from '../customer/customer.module';
import { OrdersModule } from '../orders/orders.module';
import { PrismaModule } from '../prisma/prisma.module';
import { PrismaService } from '../prisma/prisma.service';
import { ReviewsModule } from '../reviews/reviews.module';
import { RateLimiter } from '../security/rate-limiter';
import { applyTrustedProxies } from '../security/trusted-proxies';
import { AuthModule } from './auth.module';
import { hashSecret } from './recovery-secrets';
import {
  assertDisposableConnection,
  readDisposableTarget,
} from '../../test/support/disposable-database';

const suite = process.env.TEST_DATABASE_URL ? describe : describe.skip;

suite('Fase 09 com PostgreSQL real', () => {
  const saved = {
    DATABASE_URL: process.env.DATABASE_URL,
    JWT_SECRET: process.env.JWT_SECRET,
    ADMIN_JWT_SECRET: process.env.ADMIN_JWT_SECRET,
  };
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let ana: string;
  let bia: string;
  let productId: string;

  const server = () => app.getHttpServer();
  const admin = () => `Bearer ${jwt.sign({ role: 'admin' }, 'int-admin-secret')}`;
  const session = (id: string) => `Bearer ${jwt.sign({ userId: id }, 'int-customer-secret')}`;

  let assertDisposable: () => Promise<void>;

  beforeAll(async () => {
    const target = readDisposableTarget(process.env);
    const client = new Client({ connectionString: target.url });
    await client.connect();
    try {
      await assertDisposableConnection(async (sql) => (await client.query(sql)).rows, target);
    } finally {
      await client.end();
    }

    process.env.DATABASE_URL = target.url;
    process.env.JWT_SECRET = 'int-customer-secret';
    process.env.ADMIN_JWT_SECRET = 'int-admin-secret';

    const moduleRef = await Test.createTestingModule({
      imports: [PrismaModule, AuthModule, AdminModule, OrdersModule, CustomerModule, ReviewsModule],
    }).compile();
    app = moduleRef.createNestApplication<NestExpressApplication>();
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    await app.init();
    prisma = moduleRef.get(PrismaService);
    assertDisposable = () =>
      assertDisposableConnection(
        (sql) => prisma.$queryRawUnsafe<Record<string, unknown>[]>(sql),
        target,
      );
  });

  beforeEach(async () => {
    await assertDisposable();
    await prisma.$executeRawUnsafe(
      'TRUNCATE "AdminAuditLog", "Review", "OrderEvent", "PasswordResetToken", "EmailRecoveryChallenge", "PaymentLog", "PaymentAttempt", "Payment", "OrderItem", "Order", "CartItem", "Address", "Customer", "ProductVariant", "Product", "Category" CASCADE',
    );
    // Cada teste começa com os limites zerados.
    clearLimits();
    applyTrustedProxies(app, undefined);

    const password = await bcrypt.hash('senha123', 10);
    const create = (name: string, email: string) =>
      prisma.customer.create({ data: { name, surname: 'Teste', email, password } });
    ana = (await create('Ana Maria', 'ana@teste.invalid')).id;
    bia = (await create('Bia', 'bia@teste.invalid')).id;
    const category = await prisma.category.create({ data: { name: 'Camisas', slug: 'camisas' } });
    productId = (
      await prisma.product.create({
        data: {
          name: 'Camisa',
          slug: 'camisa',
          price: 100,
          image: '/images/placeholder.png',
          stock: 10,
          categoryId: category.id,
        },
      })
    ).id;
  });

  afterAll(async () => {
    await app?.close();
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  const order = (customerId: string, status: string, paymentStatus: string) =>
    prisma.order.create({
      data: {
        customerId,
        status,
        subtotal: 100,
        total: 100,
        items: { create: { productId, quantity: 1, price: 100 } },
        payment: { create: { method: 'pix', status: paymentStatus, amount: 100 } },
      },
    });

  async function recoveryCode(customerId: string) {
    const response = await request(server())
      .post('/auth/recovery-code')
      .set('Authorization', session(customerId))
      .send({ currentPassword: 'senha123' })
      .expect(201);
    return (response.body as { code: string }).code;
  }

  const redeem = (email: string, code: string) =>
    request(server()).post('/auth/recovery/redeem').send({ email, code });
  const reset = (token: string, password = 'nova-senha-9') =>
    request(server()).post('/auth/recovery/reset').send({ token, password });
  const clearLimits = () => {
    const limiter = app.select(AuthModule).get(RateLimiter, { strict: true });
    (limiter as unknown as { windows: Map<string, unknown> }).windows.clear();
  };
  const tokenFor = async (email: string, code: string) =>
    ((await redeem(email, code).expect(200)).body as { token: string }).token;

  describe('recuperação de senha', () => {
    it('gera código só com a senha atual e guarda apenas o hash', async () => {
      await request(server())
        .post('/auth/recovery-code')
        .set('Authorization', session(ana))
        .send({ currentPassword: 'errada' })
        .expect(400);
      const code = await recoveryCode(ana);
      expect(code).toMatch(/^([2-9A-HJ-NP-Z]{5}-){5}[2-9A-HJ-NP-Z]$/);
      const stored = await prisma.customer.findUniqueOrThrow({ where: { id: ana } });
      expect(stored.recoveryCodeHash).toMatch(/^[0-9a-f]{64}$/);
      expect(JSON.stringify(stored)).not.toContain(code.replace(/-/g, ''));
    });

    it('responde igual para conta inexistente, e-mail sem código e código errado', async () => {
      await recoveryCode(ana);
      const bodies: unknown[] = [];
      for (const email of ['ninguem@teste.invalid', 'bia@teste.invalid', 'ana@teste.invalid']) {
        const response = await redeem(email, 'AAAAA-AAAAA').expect(400);
        bodies.push(response.body as unknown);
      }
      expect(bodies[0]).toEqual(bodies[1]);
      expect(bodies[1]).toEqual(bodies[2]);
    });

    it('não aceita o código de uma conta com o e-mail de outra', async () => {
      const code = await recoveryCode(ana);
      await redeem('bia@teste.invalid', code).expect(400);
      await redeem('ANA@teste.invalid', code.toLowerCase()).expect(200);
    });

    it('mantém um só link ativo em pedidos simultâneos e não consome o código', async () => {
      const code = await recoveryCode(ana);
      const results = await Promise.all(
        Array.from({ length: 4 }, () => redeem('ana@teste.invalid', code)),
      );
      expect(results.map((result) => result.status)).toEqual([200, 200, 200, 200]);
      expect(
        await prisma.passwordResetToken.count({ where: { usedAt: null, revokedAt: null } }),
      ).toBe(1);
      const account = await prisma.customer.findUniqueOrThrow({ where: { id: ana } });
      expect(account.recoveryCodeHash).not.toBeNull();
    });

    it('permite pedir outro link quando o anterior vence ou se perde', async () => {
      const code = await recoveryCode(ana);
      const lost = await tokenFor('ana@teste.invalid', code);
      const expired = await tokenFor('ana@teste.invalid', code);
      await reset(lost).expect(400);
      await prisma.passwordResetToken.updateMany({
        data: { expiresAt: new Date(Date.now() - 1) },
      });
      await reset(expired).expect(400);
      // Falhas não consomem o código.
      await reset(await tokenFor('ana@teste.invalid', code)).expect(200);
      // A redefinição bem-sucedida consome.
      await redeem('ana@teste.invalid', code).expect(400);
    });

    it('invalida os links quando um novo código é gerado', async () => {
      const old = await recoveryCode(ana);
      const link = await tokenFor('ana@teste.invalid', old);
      const fresh = await recoveryCode(ana);
      await reset(link).expect(400);
      await redeem('ana@teste.invalid', old).expect(400);
      await redeem('ana@teste.invalid', fresh).expect(200);
    });

    it('prende o link à geração do código e à versão da sessão', async () => {
      for (const change of [{ recoveryCodeHash: 'f'.repeat(64) }, { sessionVersion: 7 }]) {
        clearLimits();
        const link = await tokenFor('ana@teste.invalid', await recoveryCode(ana));
        // Simula a mudança sem revogar o link: o vínculo sozinho precisa recusá-lo.
        await prisma.customer.update({ where: { id: ana }, data: change });
        await reset(link).expect(400);
      }
    });

    it('não gera deadlock entre redefinição, novo link e novo código', async () => {
      let password = 'senha123';
      for (let round = 0; round < 6; round += 1) {
        clearLimits();
        const account = await prisma.customer.findUniqueOrThrow({ where: { id: ana } });
        const auth = `Bearer ${jwt.sign({ userId: ana, v: account.sessionVersion }, 'int-customer-secret')}`;
        const generate = () =>
          request(server())
            .post('/auth/recovery-code')
            .set('Authorization', auth)
            .send({ currentPassword: password });
        const code = ((await generate().expect(201)).body as { code: string }).code;
        const link = await tokenFor('ana@teste.invalid', code);
        const next = `troca-senha-${round}`;
        const [changed, ...others] = await Promise.all([
          reset(link, next),
          redeem('ana@teste.invalid', code),
          generate(),
          request(server())
            .post(`/admin/customers/${ana}/password-reset`)
            .set('Authorization', admin())
            .send({ recoveryCode: code }),
        ]);
        for (const result of [changed, ...others]) {
          expect(result.status).toBeLessThan(500);
        }
        if (changed.status === 200) password = next;
        const after = await prisma.customer.findUniqueOrThrow({ where: { id: ana } });
        expect(await bcrypt.compare(password, after.password)).toBe(true);
        expect(
          await prisma.passwordResetToken.count({ where: { usedAt: null, revokedAt: null } }),
        ).toBeLessThanOrEqual(1);
      }
    });

    it('limita a senha nova a 72 bytes, sem afetar senhas já existentes', async () => {
      const link = await tokenFor('ana@teste.invalid', await recoveryCode(ana));
      await reset(link, 'é'.repeat(37)).expect(400);
      await reset(link, 'é'.repeat(36)).expect(200);
      const register = (email: string, password: string) =>
        request(server())
          .post('/auth/register')
          .send({ name: 'Nova', surname: 'Conta', email, password });
      await register('longa@teste.invalid', 'a'.repeat(73)).expect(400);
      await register('emoji@teste.invalid', '🔒'.repeat(19)).expect(400);
      await register('justa@teste.invalid', 'a'.repeat(72)).expect(201);

      // Senha antiga com mais de 72 bytes continua entrando.
      const legacy = 'z'.repeat(90);
      await prisma.customer.update({
        where: { id: bia },
        data: { password: await bcrypt.hash(legacy, 10) },
      });
      await request(server())
        .post('/auth/login')
        .send({ email: 'bia@teste.invalid', password: legacy })
        .expect(201);
    });

    it('não escreve senha, código, token nem hash nos logs', async () => {
      const written: string[] = [];
      const capture = (chunk: unknown) => {
        written.push(String(chunk));
        return true;
      };
      const spies = [
        jest.spyOn(process.stdout, 'write').mockImplementation(capture),
        jest.spyOn(process.stderr, 'write').mockImplementation(capture),
        ...(['log', 'warn', 'error'] as const).map((level) =>
          jest.spyOn(console, level).mockImplementation((...args: unknown[]) => {
            written.push(args.join(' '));
          }),
        ),
      ];
      let secrets: string[] = [];
      try {
        const code = await recoveryCode(ana);
        const link = await tokenFor('ana@teste.invalid', code);
        await reset('a'.repeat(43)).expect(400);
        await reset(link, 'segredo-novo-1').expect(200);
        secrets = [code, code.replace(/-/g, ''), link, hashSecret(link), 'segredo-novo-1'];
      } finally {
        spies.forEach((spy) => spy.mockRestore());
      }
      for (const secret of secrets) expect(written.join('\n')).not.toContain(secret);
    });

    it('troca a senha, preserva o bcrypt e encerra as sessões anteriores', async () => {
      const before = session(ana);
      await request(server()).get('/reviews/mine').set('Authorization', before).expect(200);
      const token = await tokenFor('ana@teste.invalid', await recoveryCode(ana));
      const stored = await prisma.passwordResetToken.findFirstOrThrow();
      expect(stored.tokenHash).toBe(hashSecret(token));
      expect(stored.expiresAt.getTime() - stored.createdAt.getTime()).toBeLessThanOrEqual(901_000);

      await reset(token).expect(200);
      const account = await prisma.customer.findUniqueOrThrow({ where: { id: ana } });
      expect(account.password).toMatch(/^\$2b\$10\$/);
      await request(server()).get('/reviews/mine').set('Authorization', before).expect(401);
      await request(server())
        .post('/auth/login')
        .send({ email: 'ana@teste.invalid', password: 'senha123' })
        .expect(401);
      const login = await request(server())
        .post('/auth/login')
        .send({ email: 'ana@teste.invalid', password: 'nova-senha-9' })
        .expect(201);
      await request(server())
        .get('/reviews/mine')
        .set('Authorization', `Bearer ${(login.body as { token: string }).token}`)
        .expect(200);
      // A conta de outra pessoa não é afetada.
      await request(server()).get('/reviews/mine').set('Authorization', session(bia)).expect(200);
    });

    it('recusa token usado e inventado', async () => {
      const link = await tokenFor('ana@teste.invalid', await recoveryCode(ana));
      await reset('a'.repeat(43)).expect(400);
      await reset(link).expect(200);
      await reset(link).expect(400);
    });

    it('só um entre usos simultâneos do mesmo link altera a senha', async () => {
      const token = await tokenFor('ana@teste.invalid', await recoveryCode(ana));
      const results = await Promise.all(
        ['primeira-1', 'segunda-22', 'terceira-3'].map((password) => reset(token, password)),
      );
      expect(results.map((result) => result.status).sort()).toEqual([200, 400, 400]);
      const account = await prisma.customer.findUniqueOrThrow({ where: { id: ana } });
      expect(account.sessionVersion).toBe(1);
    });

    it('limita tentativas por e-mail, existindo ou não a conta', async () => {
      for (const email of ['ana@teste.invalid', 'ninguem@teste.invalid']) {
        for (let attempt = 0; attempt < 5; attempt += 1) await redeem(email, 'X').expect(400);
        await redeem(email, 'X').expect(429);
      }
    });

    it('limita tentativas por token', async () => {
      for (let attempt = 0; attempt < 5; attempt += 1) await reset('b'.repeat(43)).expect(400);
      await reset('b'.repeat(43)).expect(429);
    });

    const flood = async (forwarded: (attempt: number) => string) => {
      const statuses: number[] = [];
      for (let attempt = 0; attempt < 31; attempt += 1) {
        const response = await redeem(`alvo${attempt}@teste.invalid`, 'X').set(
          'X-Forwarded-For',
          forwarded(attempt),
        );
        statuses.push(response.status);
      }
      return statuses;
    };

    it('ignora X-Forwarded-For falsificado em acesso direto', async () => {
      const statuses = await flood((attempt) => `198.51.100.${attempt}`);
      expect(statuses.filter((status) => status === 429)).toHaveLength(1);
    });

    it('não confia em quem não é o proxy configurado', async () => {
      applyTrustedProxies(app, '10.9.8.7');
      expect((await flood((attempt) => `198.51.100.${attempt}`)).at(-1)).toBe(429);
    });

    it('com proxy confiável, separa clientes e descarta o começo forjado', async () => {
      applyTrustedProxies(app, 'loopback');
      expect(await flood((attempt) => `198.51.100.${attempt}`)).not.toContain(429);
      clearLimits();
      // O proxy acrescenta o endereço real no fim; o que vem antes é do chamador.
      expect((await flood((attempt) => `192.0.2.${attempt}, 203.0.113.5`)).at(-1)).toBe(429);
    });

    it('não entrega o código nem o hash em respostas do cliente ou do painel', async () => {
      await recoveryCode(ana);
      for (const [path, authorization] of [
        [`/customer/${ana}/profile`, session(ana)],
        ['/admin/customers', admin()],
        [`/admin/customers/${ana}`, admin()],
        [`/admin/customers/${ana}/recovery`, admin()],
      ]) {
        const response = await request(server()).get(path).set('Authorization', authorization);
        expect(response.status).toBe(200);
        expect(response.text).not.toMatch(/recoveryCodeHash|password"|sessionVersion|\$2b\$/);
      }
    });
  });

  describe('recuperação assistida no painel', () => {
    const issue = (id: string, recovery: string, authorization = admin()) =>
      request(server())
        .post(`/admin/customers/${id}/password-reset`)
        .set('Authorization', authorization)
        .send({ recoveryCode: recovery });

    it('exige administrador', async () => {
      await request(server()).get(`/admin/customers/${ana}/recovery`).expect(401);
      await issue(ana, 'X', session(ana)).expect(401);
      await issue(ana, 'X', `Bearer ${jwt.sign({ userId: ana }, 'int-admin-secret')}`).expect(401);
    });

    it('recusa sem código válido da própria conta e registra a tentativa', async () => {
      const codeOfBia = await recoveryCode(bia);
      await issue(ana, 'QUALQUER').expect(409);
      await issue(ana, codeOfBia).expect(409);
      expect(await prisma.passwordResetToken.count()).toBe(0);
      expect(
        await prisma.adminAuditLog.count({ where: { action: 'password-reset-refused' } }),
      ).toBe(2);
    });

    it('reemite o link enquanto o código valer, sem registrar segredos', async () => {
      const code = await recoveryCode(ana);
      const first = (await issue(ana, code).expect(201)).body as { token: string };
      const second = (await issue(ana, code).expect(201)).body as { token: string };
      const logs = JSON.stringify(await prisma.adminAuditLog.findMany());
      expect(logs).toContain('password-reset-issued');
      for (const secret of [first.token, second.token, code]) expect(logs).not.toContain(secret);
      await reset(first.token).expect(400);
      await reset(second.token).expect(200);
      await issue(ana, code).expect(409);
    });

    it('limita a emissão administrativa por conta', async () => {
      for (let attempt = 0; attempt < 5; attempt += 1) await issue(ana, 'X').expect(409);
      await issue(ana, 'X').expect(429);
      await issue(bia, 'X').expect(409);
    });

    it('não oferece rota para o administrador escolher a senha', async () => {
      await request(server())
        .post(`/admin/customers/${ana}/password-reset`)
        .set('Authorization', admin())
        .send({ recoveryCode: 'X', password: 'escolhida-1' })
        .expect(400);
    });
  });

  describe('pedidos e logística', () => {
    const tracking = {
      carrier: 'Correios',
      trackingCode: 'AA123456789BR',
      trackingUrl: 'https://rastreamento.correios.com.br/',
    };
    const track = (id: string, body: object, authorization = admin()) =>
      request(server())
        .patch(`/admin/orders/${id}/tracking`)
        .set('Authorization', authorization)
        .send(body);

    it('não mostra pedidos de outra conta', async () => {
      const own = await order(ana, 'paid', 'paid');
      await request(server())
        .get(`/orders/order/${own.id}`)
        .set('Authorization', session(bia))
        .expect(404);
      await request(server()).get(`/orders/${ana}`).set('Authorization', session(bia)).expect(403);
      await request(server())
        .get(`/customer/${ana}/orders`)
        .set('Authorization', session(bia))
        .expect(403);
      await request(server()).get(`/orders/order/${own.id}`).expect(401);
    });

    it('registra rastreio e status reais, sem tocar no pagamento', async () => {
      const paid = await order(ana, 'paid', 'paid');
      await track(paid.id, tracking).expect(200);
      await track(paid.id, tracking).expect(200);
      await request(server())
        .patch(`/admin/orders/${paid.id}/status/shipped`)
        .set('Authorization', admin())
        .expect(200);

      const response = await request(server())
        .get(`/orders/order/${paid.id}`)
        .set('Authorization', session(ana))
        .expect(200);
      const body = response.body as {
        trackingCode: string;
        status: string;
        payment: { status: string };
        events: { status: string }[];
      };
      expect(body.trackingCode).toBe(tracking.trackingCode);
      expect(body.status).toBe('shipped');
      expect(body.payment.status).toBe('paid');
      expect(body.events.map((event) => event.status)).toEqual(['tracking', 'shipped']);
    });

    it('recusa rastreio em pedido não pago, link inseguro e quem não é administrador', async () => {
      const unpaid = await order(ana, 'pending', 'pending');
      await track(unpaid.id, tracking).expect(409);
      const paid = await order(ana, 'paid', 'paid');
      await track(paid.id, tracking, session(ana)).expect(401);
      for (const trackingUrl of ['javascript:alert(1)', 'http://x.com', 'https://a:b@x.com']) {
        await track(paid.id, { ...tracking, trackingUrl }).expect(400);
      }
      await track(paid.id, { ...tracking, trackingCode: '<script>' }).expect(400);
      expect(await prisma.orderEvent.count()).toBe(0);
    });
  });

  describe('avaliações', () => {
    const save = (customerId: string, body: object, product = productId) =>
      request(server())
        .put(`/reviews/product/${product}`)
        .set('Authorization', session(customerId))
        .send(body);
    const summary = async () =>
      (await request(server()).get(`/reviews/product/${productId}`).expect(200)).body as {
        count: number;
        average: number | null;
        items: { author: string; comment: string | null }[];
      };

    it('exige compra paga e entregue do próprio cliente', async () => {
      await save(ana, { rating: 5 }).expect(403);
      await order(ana, 'shipped', 'paid');
      await order(ana, 'delivered', 'pending');
      await save(ana, { rating: 5 }).expect(403);
      await order(ana, 'delivered', 'paid');
      await save(bia, { rating: 5 }).expect(403);
      await save(ana, { rating: 5 }, randomUUID()).expect(403);
      await save(ana, { rating: 5 }).expect(200);
    });

    it('mantém uma avaliação por cliente e produto, editável', async () => {
      await order(ana, 'delivered', 'paid');
      await order(ana, 'delivered', 'paid');
      await Promise.all([save(ana, { rating: 2 }), save(ana, { rating: 3 })]);
      await save(ana, { rating: 4, comment: 'Ótima' }).expect(200);
      expect(await prisma.review.count()).toBe(1);
      expect(await summary()).toMatchObject({ count: 1, average: 4 });
      const mine = await request(server()).get('/reviews/mine').set('Authorization', session(ana));
      expect(mine.body).toHaveLength(1);
    });

    it('recusa notas e conteúdos inválidos', async () => {
      await order(ana, 'delivered', 'paid');
      for (const body of [
        { rating: 0 },
        { rating: 6 },
        { rating: 4.5 },
        { rating: '5' },
        { rating: 5, comment: 'a'.repeat(1001) },
        { rating: 5, status: 'VISIBLE' },
        { rating: 5, orderId: randomUUID() },
      ]) {
        await save(ana, body).expect(400);
      }
    });

    it('não expõe dados pessoais e guarda o texto como texto puro', async () => {
      await order(ana, 'delivered', 'paid');
      await save(ana, { rating: 1, comment: '<img src=x onerror=alert(1)>\u202e' }).expect(200);
      const data = await summary();
      expect(data.items[0]).toMatchObject({
        author: 'Ana',
        comment: '<img src=x onerror=alert(1)>',
      });
      expect(JSON.stringify(data)).not.toMatch(/teste\.invalid|Teste|customerId|orderId|email/);
    });

    it('modera com motivo e justificativa, sem permitir contornar pela edição', async () => {
      await order(ana, 'delivered', 'paid');
      await save(ana, { rating: 1, comment: 'ofensa' }).expect(200);
      const { id } = await prisma.review.findFirstOrThrow();
      const moderate = (body: object, authorization = admin()) =>
        request(server())
          .patch(`/admin/reviews/${id}`)
          .set('Authorization', authorization)
          .send(body);

      await moderate({ action: 'hide', note: 'sem motivo informado' }).expect(400);
      await moderate({ action: 'hide', reason: 'low-rating', note: 'nota baixa demais' }).expect(
        400,
      );
      await moderate({ action: 'hide', reason: 'offensive', note: 'curta' }).expect(400);
      await moderate(
        { action: 'hide', reason: 'offensive', note: 'Linguagem ofensiva.' },
        session(ana),
      ).expect(401);
      expect(await summary()).toMatchObject({ count: 1, average: 1 });

      await moderate({ action: 'hide', reason: 'offensive', note: 'Linguagem ofensiva.' }).expect(
        200,
      );
      expect(await summary()).toMatchObject({ count: 0, average: null });
      const edited = await save(ana, { rating: 5, comment: 'outra' }).expect(200);
      expect(edited.body).toMatchObject({ hidden: true });
      expect(await summary()).toMatchObject({ count: 0 });

      await moderate({ action: 'restore', note: 'Texto corrigido pelo cliente.' }).expect(200);
      expect(await summary()).toMatchObject({ count: 1, average: 5 });
      expect(await prisma.adminAuditLog.count({ where: { targetId: id } })).toBe(2);
    });
  });
});
