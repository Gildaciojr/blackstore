/**
 * Fase 03 com PostgreSQL real e PagBank simulado. Apaga tabelas: só roda no banco criado
 * por test/support/provision-disposable-db.sh. Use `jest --runInBand` com o banco.
 */
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { afterAll, beforeAll, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { createHash, randomUUID } from 'crypto';
import * as jwt from 'jsonwebtoken';
import { Client } from 'pg';
import { Server } from 'http';
import request from 'supertest';

import { AdminModule } from '../admin/admin.module';
import { CouponsModule } from '../coupons/coupons.module';
import { OrdersModule } from '../orders/orders.module';
import { PrismaService } from '../prisma/prisma.service';
import { ShippingModule } from '../shipping/shipping.module';
import { PaymentModule } from './payment.module';
import { flagAttempt } from './payment-attempts';
import {
  PagbankProvider,
  type PagbankOrderResult,
  type PagbankPaymentResult,
} from './providers/pagbank.provider';
import { ReservationExpiryService } from './providers/reservation-expiry.service';
import {
  assertDisposableConnection,
  readDisposableTarget,
  type DisposableTarget,
} from '../../test/support/disposable-database';

const databaseUrl = process.env.TEST_DATABASE_URL;
const suite = databaseUrl ? describe : describe.skip;
const MINUTE = 60_000;

suite('Fase 03 com PostgreSQL real', () => {
  const env = [
    'DATABASE_URL',
    'JWT_SECRET',
    'ADMIN_JWT_SECRET',
    'PAGBANK_TOKEN',
    'PAGBANK_WEBHOOK_SECRET',
  ] as const;
  const saved = env.map((key) => [key, process.env[key]] as const);
  let app: INestApplication;
  let prisma: PrismaService;
  let sweeper: ReservationExpiryService;
  let target: DisposableTarget;
  let customerId: string;
  let addressId: string;
  let bottleId: string;
  let sequence = 0;

  const server = () => app.getHttpServer() as Server;
  const admin = () => `Bearer ${jwt.sign({ role: 'admin' }, 'int-admin-secret')}`;
  const customer = () => `Bearer ${jwt.sign({ userId: customerId }, 'int-customer-secret')}`;
  const later = (minutes: number) => new Date(Date.now() + minutes * MINUTE);

  const createPix = () => jest.spyOn(PagbankProvider.prototype, 'createPixPayment');
  const createCard = () => jest.spyOn(PagbankProvider.prototype, 'createCardPayment');
  const getOrder = () => jest.spyOn(PagbankProvider.prototype, 'getOrder');

  function result(
    status: 'pending' | 'paid' | 'failed',
    method: 'pix' | 'card',
    cents = 11480,
  ): PagbankPaymentResult {
    sequence += 1;
    return {
      providerRef: `ORDE_${sequence}`,
      providerId: `CHAR_${sequence}`,
      status,
      providerAmountCents: cents,
      qrCode: null,
      qrCodeText: method === 'pix' ? `pix-${sequence}` : null,
      qrCodeId: null,
      qrCodeExpiration: null,
      cardLast4: null,
      cardBrand: null,
    };
  }

  const UNKNOWN = { pagbankResultUnknown: true };

  function providerOrder(
    ref: string,
    orderId: string,
    providerStatus: 'WAITING' | 'PAID' | 'CANCELED',
  ): PagbankOrderResult {
    return {
      ...result(
        providerStatus === 'PAID' ? 'paid' : providerStatus === 'CANCELED' ? 'failed' : 'pending',
        'pix',
      ),
      providerRef: ref,
      providerId: ref.replace('ORDE', 'CHAR'),
      referenceId: orderId,
      providerStatus,
      currency: 'BRL',
    };
  }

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
    process.env.JWT_SECRET = 'int-customer-secret';
    process.env.ADMIN_JWT_SECRET = 'int-admin-secret';
    process.env.PAGBANK_TOKEN = 'token-ficticio';
    process.env.PAGBANK_WEBHOOK_SECRET = 'segredo-ficticio';

    const moduleRef = await Test.createTestingModule({
      imports: [AdminModule, OrdersModule, PaymentModule, CouponsModule, ShippingModule],
    }).compile();
    app = moduleRef.createNestApplication({ rawBody: true });
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    await app.init();
    prisma = app.get(PrismaService, { strict: false });
    sweeper = app.get(ReservationExpiryService, { strict: false });
  });

  afterAll(async () => {
    await app?.close();
    await prisma?.$disconnect();
    for (const [key, value] of saved) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  beforeEach(async () => {
    jest.restoreAllMocks();
    await assertDisposableConnection(
      (sql) => prisma.$queryRawUnsafe<Record<string, unknown>[]>(sql),
      target,
    );
    await prisma.$executeRawUnsafe(
      'TRUNCATE "PaymentLog","PaymentAttempt","Payment","OrderItem","Order","CartItem","Address",' +
        '"Customer","ProductVariant","Product","Category","Coupon","ShippingRate" CASCADE',
    );
    const category = await prisma.category.create({ data: { name: 'Fitness', slug: 'fitness' } });
    customerId = (
      await prisma.customer.create({
        data: {
          name: 'Ana',
          surname: 'Teste',
          email: 'ana@lab.test',
          password: '$2b$10$hashficticiohashficticiohashficticio',
          cpf: '12345678901',
        },
      })
    ).id;
    addressId = (
      await prisma.address.create({
        data: {
          customerId,
          name: 'Casa',
          street: 'Rua 1',
          number: '1',
          district: 'Centro',
          city: 'Cidade',
          state: 'GO',
          zipCode: '74000-000',
        },
      })
    ).id;
    bottleId = (
      await prisma.product.create({
        data: {
          name: 'Garrafa',
          slug: 'garrafa',
          price: 99.8,
          image: '/uploads/products/b.jpg',
          stock: 5,
          categoryId: category.id,
        },
      })
    ).id;
    await prisma.shippingRate.create({
      data: { name: 'PAC', method: 'pac', price: 15, minDays: 5, maxDays: 10, cepPrefix: '74' },
    });
  });

  async function checkout(couponCode?: string) {
    const quote = await request(server()).post('/shipping/calculate').send({ cep: '74000-000' });
    const [{ deadline }] = quote.body as Array<{ deadline: string }>;
    return request(server()).post('/orders/checkout').set('Authorization', customer()).send({
      checkoutKey: randomUUID(),
      customerId,
      addressId,
      shippingPrice: 15,
      shippingMethod: 'pac',
      shippingName: 'PAC',
      shippingDeadline: deadline,
      couponCode,
    });
  }

  async function newOrder(couponCode?: string): Promise<string> {
    await prisma.cartItem.create({ data: { customerId, productId: bottleId, quantity: 1 } });
    const quote = await checkout(couponCode);
    expect(quote.status).toBe(201);
    return (quote.body as { id: string }).id;
  }

  const send = (orderId: string, method: 'pix' | 'card', afterAttempt?: number) =>
    request(server())
      .post('/payment')
      .set('Authorization', customer())
      .send({
        orderId,
        method,
        afterAttempt,
        ...(method === 'card' ? { cardToken: 'token-ficticio' } : {}),
      });

  /** Como a tela faz: informa a tentativa recusada que o cliente está vendo. */
  async function pay(orderId: string, method: 'pix' | 'card'): Promise<request.Response> {
    const last = await prisma.paymentAttempt.findFirst({
      where: { payment: { orderId } },
      orderBy: { number: 'desc' },
    });
    return await send(orderId, method, last?.number ?? 0);
  }

  /** PIX aceito, com a validade confirmada igual à pedida mais um desvio. */
  const pixAccepted = (spy = createPix(), cents = 11480, shiftMinutes = 0) =>
    spy.mockImplementationOnce((input) =>
      Promise.resolve({
        ...result('pending', 'pix', cents),
        qrCodeExpiration: new Date(
          new Date(input.expirationDate as string).getTime() + shiftMinutes * MINUTE,
        ).toISOString(),
      }),
    );

  const reviews = async () =>
    (
      await request(server())
        .get('/admin/payment-reviews')
        .set('Authorization', admin())
        .expect(200)
    ).body as Array<{ id: string; reasons: string[] }>;

  function webhook(orderId: string, status: string, ref: string, cents = 11480) {
    const body = JSON.stringify({
      id: ref,
      reference_id: orderId,
      charges: [
        {
          id: ref.replace('ORDE', 'CHAR'),
          status,
          amount: { value: cents, currency: 'BRL' },
        },
      ],
    });
    return request(server())
      .post('/payment/webhook/segredo-ficticio')
      .set('Content-Type', 'application/json')
      .set(
        'x-authenticity-token',
        createHash('sha256').update(`token-ficticio-${body}`).digest('hex'),
      )
      .send(body);
  }

  async function state(orderId: string) {
    const order = await prisma.order.findUniqueOrThrow({
      where: { id: orderId },
      include: { items: true, payment: { include: { attempts: { orderBy: { number: 'asc' } } } } },
    });
    const product = await prisma.product.findUniqueOrThrow({ where: { id: bottleId } });
    return { order, stock: [product.stock, product.reservedStock] };
  }

  async function declinedOrder() {
    const orderId = await newOrder();
    createCard().mockResolvedValueOnce(result('failed', 'card'));
    expect((await pay(orderId, 'card')).status).toBe(201);
    return orderId;
  }

  async function expiredPix() {
    const orderId = await newOrder();
    pixAccepted();
    const response = await pay(orderId, 'pix');
    expect(response.status).toBe(201);
    return { orderId, ref: (response.body as { providerRef: string }).providerRef };
  }

  /** O cooldown da reconciliação usa updatedAt do pagamento. */
  const coolDown = () =>
    prisma.$executeRawUnsafe(`UPDATE "Payment" SET "updatedAt" = now() - interval '1 day'`);

  it('cartão aprovado baixa o estoque uma única vez', async () => {
    const orderId = await newOrder();
    createCard().mockResolvedValueOnce(result('paid', 'card'));
    expect((await pay(orderId, 'card')).status).toBe(201);
    expect((await pay(orderId, 'card')).status).toBe(201);
    const { order, stock } = await state(orderId);
    expect(order).toMatchObject({ status: 'paid', reservationStatus: 'COMMITTED' });
    expect(order.payment?.attempts.map((item) => item.status)).toEqual(['paid']);
    expect(stock).toEqual([4, 0]);
  });

  it('cartão recusado e depois PIX reaproveita o mesmo pedido', async () => {
    await prisma.coupon.create({
      data: { code: 'UNICO', discount: 10, maxUses: 1, expiresAt: later(1000) },
    });
    const orderId = await newOrder('UNICO');
    createCard().mockResolvedValueOnce(result('failed', 'card', 10482));
    expect((await pay(orderId, 'card')).status).toBe(201);
    const before = await state(orderId);
    expect(before.order).toMatchObject({ status: 'pending', reservationStatus: 'RESERVED' });
    expect(before.stock).toEqual([5, 1]);
    await request(server()).get('/coupons/UNICO').expect(400);

    const pix = createPix().mockResolvedValueOnce(result('pending', 'pix', 10482));
    const retry = await pay(orderId, 'pix');
    expect(retry.status).toBe(201);
    const ref = (retry.body as { providerRef: string }).providerRef;
    await webhook(orderId, 'PAID', ref, 10482).expect(201);
    await webhook(orderId, 'PAID', ref, 10482).expect(201);

    const after = await state(orderId);
    expect(after.order).toMatchObject({
      status: 'paid',
      total: before.order.total,
      discount: before.order.discount,
      addressId,
      shippingPrice: 15,
    });
    expect(after.order.items).toEqual(before.order.items);
    expect(after.stock).toEqual([4, 0]);
    expect(await prisma.order.count()).toBe(1);
    expect(await prisma.coupon.findFirstOrThrow()).toMatchObject({ used: 1, reserved: 0 });
    expect(after.order.payment?.attempts.map((item) => [item.method, item.status])).toEqual([
      ['card', 'failed'],
      ['pix', 'paid'],
    ]);
    expect(new Set(after.order.payment?.attempts.map((item) => item.idempotencyKey)).size).toBe(2);
    expect(pix).toHaveBeenCalledTimes(1);
  });

  it('webhooks atrasados da tentativa anterior não alteram a atual', async () => {
    const orderId = await declinedOrder();
    const first = (await state(orderId)).order.payment?.providerRef as string;
    createPix().mockResolvedValueOnce(result('pending', 'pix'));
    expect((await pay(orderId, 'pix')).status).toBe(201);

    for (const status of ['DECLINED', 'WAITING', 'DECLINED']) {
      await webhook(orderId, status, first).expect(201);
    }
    expect((await state(orderId)).order.payment?.status).toBe('pending');

    const paid = await webhook(orderId, 'PAID', first).expect(201);
    expect(paid.body).toMatchObject({
      outcome: 'manual_review',
      reason: 'paid_on_previous_attempt',
    });
    const { order, stock } = await state(orderId);
    expect(order).toMatchObject({ status: 'pending', reservationStatus: 'RESERVED' });
    expect(stock).toEqual([5, 1]);
    // Com uma cobrança paga a conferir, a reserva nunca é liberada sozinha.
    await prisma.payment.updateMany({ data: { status: 'failed' } });
    await sweeper.sweep(later(24 * 60));
    expect((await state(orderId)).order.reservationStatus).toBe('RESERVED');
  });

  it('timeout de cartão com resultado desconhecido bloqueia nova cobrança', async () => {
    const orderId = await newOrder();
    const card = createCard().mockRejectedValueOnce({ isAxiosError: true, code: 'ECONNABORTED' });
    const response = await pay(orderId, 'card');
    expect(response.status).toBe(503);
    expect((response.body as { message: string }).message).toContain('Não pague novamente');

    expect((await pay(orderId, 'card')).status).toBe(201);
    expect((await pay(orderId, 'pix')).status).toBe(409);
    expect(card).toHaveBeenCalledTimes(1);

    await sweeper.sweep(later(120));
    await sweeper.sweep(later(24 * 60));
    const { order, stock } = await state(orderId);
    expect(order).toMatchObject({ reservationStatus: 'RESERVED', reservationExpiresAt: null });
    expect(stock).toEqual([5, 1]);

    // O webhook tardio ainda resolve o pedido.
    await webhook(orderId, 'PAID', 'ORDE_9999').expect(201);
    expect((await state(orderId)).stock).toEqual([4, 0]);
  });

  it('timeout de PIX repete a mesma chave e a mesma validade', async () => {
    const orderId = await newOrder();
    const pix = createPix()
      .mockRejectedValueOnce({ isAxiosError: true, code: 'ECONNABORTED' })
      .mockResolvedValueOnce(result('pending', 'pix'));
    expect((await pay(orderId, 'pix')).status).toBe(503);
    expect((await pay(orderId, 'pix')).status).toBe(201);
    expect(pix.mock.calls[1][0].idempotencyKey).toBe(pix.mock.calls[0][0].idempotencyKey);
    expect(pix.mock.calls[1][0].expirationDate).toBe(pix.mock.calls[0][0].expirationDate);
    expect((await state(orderId)).order.payment?.attempts).toHaveLength(1);
  });

  it('rejeição definitiva responde em português e permite nova tentativa', async () => {
    const orderId = await newOrder();
    createCard().mockRejectedValueOnce({ isAxiosError: true, response: { status: 400 } });
    const response = await pay(orderId, 'card');
    expect(response.status).toBe(400);
    expect((response.body as { message: string }).message).toContain('tente outro cartão');
    createPix().mockResolvedValueOnce(result('pending', 'pix'));
    expect((await pay(orderId, 'pix')).status).toBe(201);
    expect((await state(orderId)).order.payment?.attempts).toHaveLength(2);
  });

  it('cliques simultâneos geram uma cobrança por tentativa', async () => {
    const orderId = await newOrder();
    const card = createCard().mockImplementation(
      () => new Promise((resolve) => setTimeout(() => resolve(result('failed', 'card')), 100)),
    );
    const first = await Promise.all(Array.from({ length: 8 }, () => send(orderId, 'card')));
    expect(first.every((response) => response.status === 201)).toBe(true);
    expect(card).toHaveBeenCalledTimes(1);

    const pix = createPix().mockImplementation(
      () => new Promise((resolve) => setTimeout(() => resolve(result('pending', 'pix')), 100)),
    );
    const second = await Promise.all(Array.from({ length: 8 }, () => send(orderId, 'pix', 1)));
    expect(second.every((response) => response.status === 201)).toBe(true);
    expect(pix).toHaveBeenCalledTimes(1);
    expect((await state(orderId)).order.payment?.attempts).toHaveLength(2);
    expect(await prisma.payment.count()).toBe(1);
  });

  it('limita a cinco tentativas por pedido', async () => {
    const orderId = await newOrder();
    createCard().mockImplementation(() => Promise.resolve(result('failed', 'card')));
    for (let index = 0; index < 5; index += 1)
      expect((await pay(orderId, 'card')).status).toBe(201);
    expect((await pay(orderId, 'card')).status).toBe(409);
    expect((await state(orderId)).order.payment?.attempts).toHaveLength(5);
  });

  it('PIX vencido só é encerrado após consulta e a reserva volta depois da janela', async () => {
    await prisma.coupon.create({
      data: { code: 'LAB10', discount: 10, maxUses: 5, expiresAt: later(1000) },
    });
    const orderId = await newOrder('LAB10');
    pixAccepted(createPix(), 10482);
    const ref = ((await pay(orderId, 'pix')).body as { providerRef: string }).providerRef;
    const query = getOrder().mockResolvedValue({
      ...providerOrder(ref, orderId, 'CANCELED'),
      providerAmountCents: 10482,
    });

    await coolDown();
    expect(await sweeper.sweep(later(29))).toMatchObject({ closed: 0, released: 0 });
    expect(query).not.toHaveBeenCalled();
    expect(await sweeper.sweep(later(35))).toMatchObject({ closed: 0, released: 0 });

    await coolDown();
    expect(await sweeper.sweep(later(41))).toMatchObject({ closed: 1 });
    expect((await state(orderId)).stock).toEqual([5, 1]);
    expect((await state(orderId)).order.payment?.status).toBe('failed');

    expect(await sweeper.sweep(later(20))).toMatchObject({ released: 0 });
    expect(await sweeper.sweep(later(120))).toMatchObject({ released: 1 });
    await sweeper.sweep(later(240));
    const { order, stock } = await state(orderId);
    expect(order).toMatchObject({ status: 'canceled', reservationStatus: 'RELEASED' });
    expect(stock).toEqual([5, 0]);
    expect(await prisma.coupon.findFirstOrThrow()).toMatchObject({ used: 0, reserved: 0 });
    expect((await pay(orderId, 'card')).status).toBe(409);
    const late = await webhook(orderId, 'PAID', ref, 10482).expect(201);
    expect(late.body).toMatchObject({ outcome: 'manual_review' });
    expect((await state(orderId)).stock).toEqual([5, 0]);
  });

  it('PIX pago sem webhook é confirmado pela varredura', async () => {
    const { orderId, ref } = await expiredPix();
    getOrder().mockResolvedValue(providerOrder(ref, orderId, 'PAID'));
    await coolDown();
    await sweeper.sweep(later(45));
    const { order, stock } = await state(orderId);
    expect(order).toMatchObject({ status: 'paid', reservationStatus: 'COMMITTED' });
    expect(stock).toEqual([4, 0]);
  });

  it('falha na consulta mantém a reserva', async () => {
    const { orderId } = await expiredPix();
    getOrder().mockRejectedValue({ isAxiosError: true, code: 'ECONNABORTED' });
    await coolDown();
    await sweeper.sweep(later(45));
    expect((await state(orderId)).stock).toEqual([5, 1]);
    expect((await state(orderId)).order.payment?.status).toBe('pending');
  });

  it('PIX antigo sem validade registrada nunca é encerrado automaticamente', async () => {
    const { orderId, ref } = await expiredPix();
    await prisma.paymentAttempt.updateMany({ data: { expiresAt: null } });
    getOrder().mockResolvedValue(providerOrder(ref, orderId, 'WAITING'));
    await coolDown();
    await sweeper.sweep(later(24 * 60));
    expect((await state(orderId)).order.payment?.status).toBe('pending');
    expect((await state(orderId)).order.reservationExpiresAt).toBeNull();
    expect((await state(orderId)).stock).toEqual([5, 1]);
  });

  it('pedido sem pagamento libera a reserva e recusa cobrança posterior', async () => {
    const orderId = await newOrder();
    expect(await sweeper.sweep(later(29))).toMatchObject({ released: 0 });
    expect(await sweeper.sweep(later(31))).toMatchObject({ released: 1 });
    expect((await state(orderId)).stock).toEqual([5, 0]);
    const card = createCard();
    const response = await pay(orderId, 'card');
    expect(response.status).toBe(409);
    expect((response.body as { message: string }).message).toContain('expirou');
    expect(card).not.toHaveBeenCalled();
  });

  it('expiração concorrendo com o pagamento nunca cobra sem reserva nem duplica baixa', async () => {
    for (let round = 0; round < 12; round += 1) {
      await prisma.product.update({ where: { id: bottleId }, data: { stock: 5 } });
      const orderId = await declinedOrder();
      await prisma.order.update({
        where: { id: orderId },
        data: { reservationExpiresAt: later(0.01) },
      });
      const card = createCard().mockReset();
      card.mockImplementation(() => Promise.resolve(result('paid', 'card')));
      const [response] = await Promise.all([send(orderId, 'card', 1), sweeper.sweep(later(1))]);
      const { order, stock } = await state(orderId);
      if (order.reservationStatus === 'COMMITTED') {
        expect(stock).toEqual([4, 0]);
      } else {
        expect(response.status).toBe(409);
        expect(card).not.toHaveBeenCalled();
        expect(stock).toEqual([5, 0]);
      }
    }
  });

  it('expiração, webhook pago, novo checkout e edição de estoque preservam os totais', async () => {
    for (let round = 0; round < 10; round += 1) {
      await prisma.product.update({
        where: { id: bottleId },
        data: { stock: 5, reservedStock: 0 },
      });
      const { orderId, ref } = await expiredPix();
      await prisma.payment.update({ where: { orderId }, data: { status: 'failed' } });
      await prisma.paymentAttempt.updateMany({
        where: { payment: { orderId } },
        data: { status: 'failed' },
      });
      await prisma.order.update({
        where: { id: orderId },
        data: { reservationExpiresAt: later(0) },
      });
      await prisma.cartItem.create({ data: { customerId, productId: bottleId, quantity: 1 } });

      const [, hook, second, edit] = await Promise.all([
        sweeper.sweep(later(1)),
        webhook(orderId, 'PAID', ref),
        checkout(),
        request(server())
          .patch(`/admin/products/${bottleId}`)
          .set('Authorization', admin())
          .send({ stock: 8, expectedStock: 5 }),
      ]);
      expect(hook.status).toBe(201);
      expect(second.status).toBe(201);
      expect([200, 409]).toContain(edit.status);

      const { order, stock } = await state(orderId);
      // Um PAID para cobrança já dada como falha nunca baixa estoque; vira revisão.
      const attempt = order.payment?.attempts[0];
      expect(attempt?.reviewReason).toMatch(/^paid_after_/);
      const held = order.reservationStatus === 'RESERVED' ? 1 : 0;
      expect(stock).toEqual([edit.status === 200 ? 8 : 5, 1 + held]);
      await prisma.order.update({
        where: { id: (second.body as { id: string }).id },
        data: { reservationExpiresAt: later(0) },
      });
      await sweeper.sweep(later(1));
      expect((await state(orderId)).stock[1]).toBe(held);
      await prisma.order.update({
        where: { id: orderId },
        data: { reservationStatus: 'RELEASED' },
      });
    }
  });

  it('pedido não pago nunca é enviado; pago segue o fluxo', async () => {
    const ship = (orderId: string, status: string) =>
      request(server())
        .patch(`/admin/orders/${orderId}/status/${status}`)
        .set('Authorization', admin());

    const unpaid = await declinedOrder();
    for (const status of ['processing', 'shipped', 'delivered']) {
      await ship(unpaid, status).expect(409);
    }

    const paid = await newOrder();
    createCard().mockResolvedValueOnce(result('paid', 'card'));
    expect((await pay(paid, 'card')).status).toBe(201);
    await ship(paid, 'delivered').expect(409);
    await ship(paid, 'shipped').expect(200);
    await ship(paid, 'delivered').expect(200);
    expect((await state(paid)).order.status).toBe('delivered');
  });

  describe('correções da revisão independente', () => {
    it('PIX pendente após o vencimento nunca vira falha pelo prazo', async () => {
      const { orderId, ref } = await expiredPix();
      getOrder().mockResolvedValue(providerOrder(ref, orderId, 'WAITING'));
      for (const minutes of [41, 120, 24 * 60, 72 * 60]) {
        await coolDown();
        await sweeper.sweep(later(minutes));
      }
      const held = await state(orderId);
      expect(held.order.payment?.status).toBe('pending');
      expect(held.order.reservationStatus).toBe('RESERVED');
      expect(held.stock).toEqual([5, 1]);
      expect(held.order.payment?.attempts[0].reviewReason).toBe('pix_expiry_not_confirmed');
      expect((await reviews()).map((item) => item.id)).toEqual([orderId]);
      expect((await pay(orderId, 'card')).status).toBe(409);

      // O cancelamento declarado pelo PagBank encerra e limpa a revisão.
      await webhook(orderId, 'CANCELED', ref).expect(201);
      const closed = await state(orderId);
      expect(closed.order.payment?.attempts[0]).toMatchObject({
        status: 'failed',
        reviewReason: null,
      });
      expect(await reviews()).toEqual([]);
      await sweeper.sweep(later(5 * 24 * 60));
      expect((await state(orderId)).stock).toEqual([5, 0]);
    });

    it('usa a validade confirmada pelo provedor, não a pedida', async () => {
      const orderId = await newOrder();
      pixAccepted(createPix(), 11480, 60);
      expect((await pay(orderId, 'pix')).status).toBe(201);
      const { order } = await state(orderId);
      const [attempt] = order.payment!.attempts;
      expect(attempt.expiresAt!.getTime() - attempt.requestedExpiresAt!.getTime()).toBe(
        60 * MINUTE,
      );
      expect(order.reservationExpiresAt).toEqual(attempt.expiresAt);
      const query = getOrder().mockResolvedValue(
        providerOrder(attempt.providerRef as string, orderId, 'CANCELED'),
      );
      await coolDown();
      await sweeper.sweep(later(45));
      await sweeper.sweep(later(95));
      expect(query).not.toHaveBeenCalled();
      await coolDown();
      await sweeper.sweep(later(101));
      expect(query).toHaveBeenCalledTimes(1);
      expect((await state(orderId)).order.payment?.status).toBe('failed');
    });

    it('PAID tardio gera revisão persistente e impede novas cobranças', async () => {
      const orderId = await declinedOrder();
      const first = (await state(orderId)).order.payment?.providerRef as string;
      await webhook(orderId, 'PAID', first).expect(201);
      const { order, stock } = await state(orderId);
      expect(order.payment?.attempts[0]).toMatchObject({
        status: 'paid',
        reviewReason: 'paid_after_failure',
      });
      expect(stock).toEqual([5, 1]);
      const card = createCard().mockClear();
      expect((await pay(orderId, 'card')).status).toBe(409);
      expect(card).not.toHaveBeenCalled();
      await sweeper.sweep(later(24 * 60));
      expect((await state(orderId)).order.reservationStatus).toBe('RESERVED');
      expect((await reviews())[0]).toMatchObject({
        id: orderId,
        reasons: ['paid_after_failure'],
      });
    });

    it.each(['paid', 'failed', 'pending'] as const)(
      'resposta síncrona %s de tentativa anterior não toca a atual',
      async (status) => {
        const orderId = await newOrder();
        const late = result(status, 'card');
        let answer!: (value: PagbankPaymentResult) => void;
        createCard().mockImplementationOnce(
          () => new Promise<PagbankPaymentResult>((resolve) => (answer = resolve)),
        );
        const first = send(orderId, 'card').then((response) => response.status);
        while (!answer) await new Promise((resolve) => setTimeout(resolve, 10));

        await webhook(orderId, 'DECLINED', late.providerRef).expect(201);
        pixAccepted();
        expect((await send(orderId, 'pix', 1)).status).toBe(201);
        const before = (await state(orderId)).order.payment!;
        answer(late);
        await first;

        const after = (await state(orderId)).order.payment!;
        expect(after).toMatchObject({
          status: 'pending',
          method: 'pix',
          providerRef: before.providerRef,
          providerId: before.providerId,
        });
        expect(after.attempts[1].providerRef).toBe(before.providerRef);
        expect(after.attempts[0].providerRef).toBe(late.providerRef);
        expect(after.attempts[0].reviewReason).toBe(
          status === 'paid' ? 'paid_on_previous_attempt' : null,
        );
      },
    );

    it('recusa imediata não vira cobrança extra por repetição ou atraso', async () => {
      const orderId = await newOrder();
      const card = createCard().mockImplementation(() => Promise.resolve(result('failed', 'card')));
      await Promise.all(Array.from({ length: 8 }, () => send(orderId, 'card')));
      await send(orderId, 'card');
      await send(orderId, 'card', 0);
      await send(orderId, 'pix', 0);
      expect(card).toHaveBeenCalledTimes(1);

      await Promise.all(Array.from({ length: 8 }, () => send(orderId, 'card', 1)));
      await send(orderId, 'card', 1);
      expect(card).toHaveBeenCalledTimes(2);
      expect((await state(orderId)).order.payment?.attempts).toHaveLength(2);
    });

    it('corrida entre reconciliação, expiração, webhook e nova tentativa', async () => {
      for (let round = 0; round < 15; round += 1) {
        await prisma.product.update({
          where: { id: bottleId },
          data: { stock: 5, reservedStock: 0 },
        });
        const { orderId, ref } = await expiredPix();
        getOrder().mockResolvedValue(providerOrder(ref, orderId, 'CANCELED'));
        createCard().mockImplementation(() => Promise.resolve(result('paid', 'card')));
        await coolDown();
        await Promise.all([
          sweeper.sweep(later(45)),
          request(server()).post(`/payment/${orderId}/reconcile`).set('Authorization', customer()),
          webhook(orderId, round % 2 ? 'PAID' : 'CANCELED', ref),
          send(orderId, 'card', 1),
        ]);
        const { order, stock } = await state(orderId);
        const paid = order.payment!.attempts.filter((item) => item.status === 'paid');
        if (order.reservationStatus === 'COMMITTED') {
          expect(stock).toEqual([4, 0]);
          // Se as duas cobranças entraram, a excedente fica visível para revisão.
          if (paid.length > 1) expect(paid.some((item) => item.reviewReason)).toBe(true);
        } else {
          expect(order.reservationStatus).toBe('RESERVED');
          expect(stock).toEqual([5, 1]);
        }
        await prisma.order.update({
          where: { id: orderId },
          data: { reservationStatus: 'RELEASED' },
        });
      }
    });

    it('identificador repetido não escolhe pagamento nenhum', async () => {
      const first = await expiredPix();
      const second = await expiredPix();
      await prisma.payment.updateMany({ data: { providerRef: 'ORDE_DUP', providerId: null } });
      await prisma.paymentAttempt.updateMany({
        data: { providerRef: 'ORDE_DUP', providerId: null },
      });
      const body = JSON.stringify({ id: 'ORDE_DUP', charges: [{ status: 'PAID' }] });
      const response = await request(server())
        .post('/payment/webhook/segredo-ficticio')
        .set('Content-Type', 'application/json')
        .set(
          'x-authenticity-token',
          createHash('sha256').update(`token-ficticio-${body}`).digest('hex'),
        )
        .send(body)
        .expect(201);
      expect(response.body).toMatchObject({ reason: 'ambiguous_identifier' });
      for (const { orderId } of [first, second]) {
        const { order } = await state(orderId);
        expect(order.payment?.status).toBe('pending');
        expect(order.payment?.attempts[0].reviewReason).toBe('ambiguous_identifier');
      }
    });

    it('revisão manual exige admin e mostra pedido, valor e histórico', async () => {
      const orderId = await newOrder();
      createCard().mockRejectedValueOnce({ isAxiosError: true, code: 'ECONNABORTED' });
      expect((await pay(orderId, 'card')).status).toBe(503);
      await request(server()).get('/admin/payment-reviews').expect(401);
      await request(server())
        .get('/admin/payment-reviews')
        .set('Authorization', customer())
        .expect(401);
      const [review] = (await reviews()) as unknown as Array<Record<string, unknown>>;
      expect(review).toMatchObject({
        id: orderId,
        total: 114.8,
        reasons: ['unknown_result'],
        payment: { status: 'pending', attempts: [{ number: 1, method: 'card' }] },
      });
      expect(JSON.stringify(review)).not.toContain('password');
      const reconciled = await request(server())
        .post(`/payment/${orderId}/reconcile/admin`)
        .set('Authorization', admin());
      expect(reconciled.status).toBe(201);
    });

    it('pagamento sem histórico, criado pelo código anterior, é tratado com segurança', async () => {
      const orderId = await newOrder();
      await prisma.payment.create({
        data: {
          orderId,
          method: 'pix',
          status: 'pending',
          amount: 114.8,
          provider: 'pagbank',
          providerRef: 'ORDE_LEGADO',
        },
      });
      await prisma.order.update({
        where: { id: orderId },
        data: { reservationExpiresAt: later(-60) },
      });
      getOrder().mockResolvedValue(providerOrder('ORDE_LEGADO', orderId, 'WAITING'));
      await coolDown();
      await sweeper.sweep(later(1));
      const { order, stock } = await state(orderId);
      expect(stock).toEqual([5, 1]);
      expect(order.payment?.attempts[0].reviewReason).toBe('pix_expiry_unknown');
    });

    it('a varredura registra a falha e não derruba a API', async () => {
      const broken = jest
        .spyOn(prisma.order, 'findMany')
        .mockRejectedValueOnce(new Error('banco indisponível') as never);
      await expect(sweeper.sweep()).resolves.toEqual({ released: 0, closed: 0, kept: 0 });
      broken.mockRestore();
      await newOrder();
      expect(await sweeper.sweep(later(31))).toMatchObject({ released: 1 });
    });

    it('não sobrescreve o prazo de uma tentativa aberta durante a varredura', async () => {
      const { orderId, ref } = await expiredPix();
      const fresh = later(500);
      getOrder().mockImplementation(async () => {
        await prisma.order.update({
          where: { id: orderId },
          data: { reservationExpiresAt: fresh },
        });
        return providerOrder(ref, orderId, 'WAITING');
      });
      await coolDown();
      await sweeper.sweep(later(45));
      expect((await state(orderId)).order.reservationExpiresAt).toEqual(fresh);
    });

    it('modo de drenagem para novas cobranças e libera recusados pelo caminho seguro', async () => {
      const declined = await declinedOrder();
      process.env.PAYMENT_DRAIN_MODE = 'true';
      try {
        const card = createCard().mockClear();
        expect((await pay(declined, 'card')).status).toBe(409);
        expect(card).not.toHaveBeenCalled();
        await prisma.cartItem.create({ data: { customerId, productId: bottleId, quantity: 1 } });
        expect((await checkout()).status).toBe(503);
        expect(await sweeper.sweep()).toMatchObject({ released: 1 });
        expect((await state(declined)).stock).toEqual([5, 0]);
      } finally {
        delete process.env.PAYMENT_DRAIN_MODE;
      }
    });

    it('PIX no contrato homologado: sem ID de cobrança até o webhook de pagamento', async () => {
      const orderId = await newOrder();
      createPix().mockResolvedValueOnce({ ...result('pending', 'pix'), providerId: null });
      const response = await pay(orderId, 'pix');
      expect(response.status).toBe(201);
      const ref = (response.body as { providerRef: string }).providerRef;
      expect((await state(orderId)).order.payment?.providerId).toBeNull();

      await webhook(orderId, 'PAID', ref).expect(201);
      const { order, stock } = await state(orderId);
      expect(order.payment).toMatchObject({
        status: 'paid',
        providerId: ref.replace('ORDE', 'CHAR'),
      });
      expect(order.payment?.attempts).toHaveLength(1);
      expect(stock).toEqual([4, 0]);
    });

    it('drenagem não inicia a primeira cobrança nem reenvia PIX sem resposta', async () => {
      const fresh = await newOrder();
      const silent = await newOrder();
      createPix().mockRejectedValueOnce(Object.assign(new Error('timeout'), UNKNOWN));
      await pay(silent, 'pix');
      await coolDown();
      process.env.PAYMENT_DRAIN_MODE = 'true';
      try {
        const pix = createPix().mockClear();
        const card = createCard().mockClear();
        expect((await pay(fresh, 'card')).status).toBe(409);
        expect((await state(fresh)).order.payment).toBeNull();
        await pay(silent, 'pix');
        await coolDown();
        await request(server())
          .post(`/payment/${silent}/reconcile/admin`)
          .set('Authorization', admin())
          .expect(201);
        expect(pix).not.toHaveBeenCalled();
        expect(card).not.toHaveBeenCalled();
        // O pedido nunca cobrado é liberado; o incerto continua reservado.
        await sweeper.sweep();
        expect((await state(fresh)).order.reservationStatus).toBe('RELEASED');
        expect((await state(silent)).order.reservationStatus).toBe('RESERVED');
      } finally {
        delete process.env.PAYMENT_DRAIN_MODE;
      }
    });

    it('erro definitivo no reenvio de PIX não prova que o primeiro envio falhou', async () => {
      const orderId = await newOrder();
      createPix().mockRejectedValueOnce(Object.assign(new Error('timeout'), UNKNOWN));
      await pay(orderId, 'pix');
      await prisma.$executeRawUnsafe(`UPDATE "Payment" SET "updatedAt" = now() - interval '1 day'`);
      createPix().mockRejectedValueOnce(new Error('400 do provedor'));
      await pay(orderId, 'pix');
      const { order } = await state(orderId);
      expect(order.payment?.status).toBe('pending');
      expect(order.payment?.attempts[0].reviewReason).toBe('unknown_result');
      expect((await pay(orderId, 'card')).status).toBe(409);
    });

    it('dúvida levantada depois do resultado definitivo não marca a tentativa', async () => {
      const orderId = await declinedOrder();
      const [attempt] = (await state(orderId)).order.payment!.attempts;
      await flagAttempt(prisma, attempt.id, 'pix_expiry_not_confirmed');
      expect((await state(orderId)).order.payment?.attempts[0].reviewReason).toBeNull();
    });

    it('validade recebida durante a consulta não é tratada como desconhecida', async () => {
      const orderId = await newOrder();
      createPix().mockResolvedValueOnce(result('pending', 'pix'));
      const response = await pay(orderId, 'pix');
      const ref = (response.body as { providerRef: string }).providerRef;
      const validity = later(120);
      getOrder().mockResolvedValueOnce({
        ...providerOrder(ref, orderId, 'WAITING'),
        qrCodeExpiration: validity.toISOString(),
      });
      await coolDown();
      await sweeper.sweep(later(45));
      const { order } = await state(orderId);
      expect(order.payment?.attempts[0].reviewReason).toBeNull();
      expect(order.reservationExpiresAt!.getTime()).toBe(validity.getTime() + 10 * MINUTE);
    });

    describe('liberação manual de PIX vencido', () => {
      const body = { confirmedUnpaid: true, responsible: 'Pessoa Teste' };
      const release = (orderId: string, data: object = body, token = admin()) =>
        request(server())
          .post(`/admin/payment-reviews/${orderId}/release`)
          .set('Authorization', token)
          .send(data);

      /** O que o PagBank devolve para este mesmo PIX, ainda sem pagamento. */
      async function waiting(orderId: string, ref: string): Promise<PagbankOrderResult> {
        const attempt = await prisma.paymentAttempt.findFirstOrThrow({
          where: { payment: { orderId } },
          orderBy: { number: 'desc' },
        });
        return {
          ...providerOrder(ref, orderId, 'WAITING'),
          providerId: null,
          providerAmountCents: Math.round(attempt.amount * 100),
          qrCodeText: attempt.qrCodeText,
          qrCodeExpiration: attempt.expiresAt!.toISOString(),
        };
      }

      /** PIX cuja validade confirmada terminou há uma hora. */
      async function overduePix(couponCode?: string) {
        const orderId = await newOrder(couponCode);
        pixAccepted(createPix(), couponCode ? 10482 : 11480);
        const response = await pay(orderId, 'pix');
        const ref = (response.body as { providerRef: string }).providerRef;
        await prisma.paymentAttempt.updateMany({
          where: { payment: { orderId } },
          data: { expiresAt: new Date(Date.now() - 60 * MINUTE) },
        });
        const current = await waiting(orderId, ref);
        getOrder().mockResolvedValue(current);
        await coolDown();
        return { orderId, ref, current };
      }

      it('libera uma vez, registra quem liberou e mantém o status financeiro', async () => {
        const { orderId, ref } = await overduePix();
        await release(orderId).expect(201);
        const { order, stock } = await state(orderId);
        expect(order).toMatchObject({ reservationStatus: 'RELEASED', status: 'canceled' });
        expect(order.payment?.status).toBe('pending');
        expect(stock).toEqual([5, 0]);
        const list = await request(server())
          .get('/admin/payment-reviews/releases')
          .set('Authorization', admin())
          .expect(200);
        expect((list.body as unknown[])[0]).toMatchObject({
          orderId,
          responsible: 'Pessoa Teste',
        });
        await coolDown();
        await release(orderId).expect(409);
        expect((await state(orderId)).stock).toEqual([5, 0]);

        // O dinheiro que chegar depois não baixa estoque e volta para a revisão.
        await webhook(orderId, 'PAID', ref).expect(201);
        const late = await state(orderId);
        expect(late.stock).toEqual([5, 0]);
        expect(late.order.payment?.attempts[0].reviewReason).toBe('paid_after_release');
      });

      it('exige admin, confirmação e nome', async () => {
        const { orderId } = await overduePix();
        await release(orderId, body, 'Bearer invalido').expect(401);
        await release(orderId, { responsible: 'Pessoa Teste' }).expect(400);
        await release(orderId, { confirmedUnpaid: true, responsible: '   ' }).expect(400);
        expect((await state(orderId)).order.reservationStatus).toBe('RESERVED');
      });

      it('não libera PIX dentro da validade, cartão nem sem resposta do PagBank', async () => {
        const { orderId: valid, ref } = await expiredPix();
        getOrder().mockResolvedValue(providerOrder(ref, valid, 'WAITING'));
        await coolDown();
        await release(valid).expect(409);
        const declined = await declinedOrder();
        await coolDown();
        await release(declined).expect(409);
        const { orderId } = await overduePix();
        getOrder().mockRejectedValue(new Error('indisponível'));
        const failed = await release(orderId);
        expect(failed.status).toBeGreaterThanOrEqual(400);
        for (const id of [valid, declined, orderId]) {
          expect((await state(id)).order.reservationStatus).toBe('RESERVED');
        }
      });

      it('se a consulta mostrar pago, confirma o pedido em vez de liberar', async () => {
        const { orderId, ref } = await overduePix();
        getOrder().mockResolvedValue(providerOrder(ref, orderId, 'PAID'));
        await release(orderId).expect(409);
        expect((await state(orderId)).order.reservationStatus).toBe('COMMITTED');
      });

      it('corrida entre liberação e pagamento nunca baixa nem libera duas vezes', async () => {
        const { orderId, ref } = await overduePix();
        await Promise.all([release(orderId), webhook(orderId, 'PAID', ref)]);
        const { order, stock } = await state(orderId);
        if (order.reservationStatus === 'COMMITTED') {
          expect(stock).toEqual([4, 0]);
        } else {
          expect(stock).toEqual([5, 0]);
          expect(order.payment?.attempts[0].reviewReason).toBe('paid_after_release');
        }
      });

      it.each([
        ['outro pedido', { referenceId: 'outro' }],
        ['outra cobrança', { providerRef: 'ORDE_OUTRA' }],
        ['em análise', { providerStatus: 'IN_ANALYSIS' }],
        ['sem validade', { qrCodeExpiration: null }],
        ['sem código', { qrCodeText: null }],
        ['sem valor', { providerAmountCents: null }],
        ['valor diferente', { providerAmountCents: 1 }],
        ['código diferente', { qrCodeText: 'outro-pix' }],
        [
          'validade estendida',
          { qrCodeExpiration: new Date(Date.now() + 3_600_000).toISOString() },
        ],
      ])('recusa a liberação quando a consulta atual traz %s', async (_, change) => {
        const { orderId, current } = await overduePix();
        getOrder().mockResolvedValue({ ...current, ...change });
        await release(orderId).expect(409);
        const { order, stock } = await state(orderId);
        expect(order.reservationStatus).toBe('RESERVED');
        expect(stock).toEqual([5, 1]);
      });

      it('webhook recebido durante a consulta impede a liberação', async () => {
        const { orderId, ref, current } = await overduePix();
        getOrder().mockImplementation(async () => {
          await webhook(orderId, 'IN_ANALYSIS', ref);
          return current;
        });
        await release(orderId).expect(409);
        expect((await state(orderId)).order.reservationStatus).toBe('RESERVED');
      });
    });

    it.each(['reenvio do cliente', 'reconciliação'])(
      'PIX legado sem validade original não é reenviado: %s',
      async (path) => {
        const orderId = await newOrder();
        createPix().mockRejectedValueOnce(Object.assign(new Error('timeout'), UNKNOWN));
        await pay(orderId, 'pix');
        await prisma.paymentAttempt.updateMany({
          where: { payment: { orderId } },
          data: { requestedExpiresAt: null },
        });
        await coolDown();
        const pix = createPix().mockClear();
        if (path === 'reconciliação') {
          await request(server())
            .post(`/payment/${orderId}/reconcile/admin`)
            .set('Authorization', admin())
            .expect(201);
        } else {
          await pay(orderId, 'pix');
        }
        expect(pix).not.toHaveBeenCalled();
        const { order } = await state(orderId);
        expect(order.payment?.attempts[0].reviewReason).toBe('unknown_result');
        expect(order.reservationStatus).toBe('RESERVED');
      },
    );

    it.each(['PAID', 'DECLINED'])(
      'webhook %s só com a referência não altera pedido com duas tentativas',
      async (status) => {
        const orderId = await declinedOrder();
        createPix().mockRejectedValueOnce(Object.assign(new Error('timeout'), UNKNOWN));
        await pay(orderId, 'pix');
        const response = await webhook(orderId, status, 'ORDE_DESCONHECIDA').expect(201);
        expect(response.body).toMatchObject({ reason: 'unattributed_event' });
        const { order, stock } = await state(orderId);
        expect(order.payment).toMatchObject({ status: 'pending', providerRef: null });
        expect(order.payment?.attempts[1].status).toBe('pending');
        expect(order.payment?.attempts[1].reviewReason === 'unattributed_event').toBe(
          status === 'PAID',
        );
        expect(stock).toEqual([5, 1]);
      },
    );

    it('não abre nova cobrança com tentativa anterior ainda em aberto', async () => {
      const orderId = await declinedOrder();
      pixAccepted();
      await pay(orderId, 'pix');
      const { order } = await state(orderId);
      const [first, second] = order.payment!.attempts;
      await webhook(orderId, 'CANCELED', second.providerRef as string).expect(201);
      await prisma.paymentAttempt.update({ where: { id: first.id }, data: { status: 'pending' } });
      const card = createCard().mockClear();
      expect((await pay(orderId, 'card')).status).toBe(409);
      expect(card).not.toHaveBeenCalled();
    });
  });
});
