/**
 * Fase 10 com PostgreSQL real: atacado, venda sob encomenda, preço por tamanho e
 * fornecimento. Apaga tabelas: só roda no banco descartável dos testes.
 */
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from '@jest/globals';
import { ProductSize } from '@prisma/client';
import { randomUUID } from 'crypto';
import type { Server } from 'http';
import * as jwt from 'jsonwebtoken';
import { Client } from 'pg';
import request from 'supertest';

import { AdminModule } from '../admin/admin.module';
import { CartModule } from '../cart/cart.module';
import { CustomerModule } from '../customer/customer.module';
import { OrderLifecycleService } from '../orders/order-lifecycle.service';
import { OrdersModule } from '../orders/orders.module';
import { PrismaService } from '../prisma/prisma.service';
import { ProductsModule } from '../products/products.module';
import { SearchModule } from '../search/search.module';
import { ShippingModule } from '../shipping/shipping.module';
import {
  assertDisposableConnection,
  readDisposableTarget,
  type DisposableTarget,
} from '../../test/support/disposable-database';
import { CommerceModule } from './commerce.module';

const suite = process.env.TEST_DATABASE_URL ? describe : describe.skip;

type CartLine = {
  id: string;
  quantity: number;
  channel: 'RETAIL' | 'WHOLESALE';
  unitPrice: number;
  retailPrice: number;
  variantId: string;
};

suite('Fase 10 com PostgreSQL real', () => {
  const env = ['DATABASE_URL', 'JWT_SECRET', 'ADMIN_JWT_SECRET'];
  const saved = env.map((key) => [key, process.env[key]] as const);
  let app: INestApplication;
  let prisma: PrismaService;
  let lifecycle: OrderLifecycleService;
  let target: DisposableTarget;
  let customerId: string;
  let otherId: string;
  let categoryId: string;
  let comfortId: string;
  let blouseId: string;
  const variants: Record<string, string> = {};
  const addresses: Record<string, string> = {};

  const server = () => app.getHttpServer() as Server;
  const auth = (id = customerId) => `Bearer ${jwt.sign({ userId: id }, 'int-customer-secret')}`;
  const admin = () => `Bearer ${jwt.sign({ role: 'admin' }, 'int-admin-secret')}`;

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

    const moduleRef = await Test.createTestingModule({
      imports: [
        AdminModule,
        CartModule,
        CommerceModule,
        CustomerModule,
        OrdersModule,
        ProductsModule,
        SearchModule,
        ShippingModule,
      ],
    }).compile();
    app = moduleRef.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    await app.init();
    prisma = app.get(PrismaService, { strict: false });
    lifecycle = app.get(OrderLifecycleService, { strict: false });
  });

  afterAll(async () => {
    // Deixa o modelo desligado para as outras suítes, que testam o comportamento anterior.
    await rules({ enabled: false });
    await app?.close();
    for (const [key, value] of saved) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  const rules = (data: Record<string, unknown>) =>
    prisma.commerceSettings.upsert({
      where: { id: 1 },
      create: { id: 1, ...data },
      update: data,
    });

  beforeEach(async () => {
    await assertDisposableConnection(
      (sql) => prisma.$queryRawUnsafe<Record<string, unknown>[]>(sql),
      target,
    );
    await prisma.$executeRawUnsafe(
      'TRUNCATE "SupplyEvent","PaymentLog","PaymentAttempt","Payment","OrderItem","Order",' +
        '"CartItem","Address","Customer","ProductVariant","Product","Category","Coupon",' +
        '"ShippingRate","CommerceSettings","CartOperation" CASCADE',
    );
    await rules({ enabled: true });
    categoryId = (await prisma.category.create({ data: { name: 'Fitness', slug: 'fitness' } })).id;
    for (const name of ['ana', 'bia']) {
      const customer = await prisma.customer.create({
        data: {
          name,
          surname: 'Teste',
          email: `${name}@lab.test`,
          phone: '62999990000',
          password: '$2b$10$hashficticiohashficticiohashficticio',
        },
      });
      if (name === 'ana') customerId = customer.id;
      else otherId = customer.id;
      addresses[customer.id] = (
        await prisma.address.create({
          data: {
            customerId: customer.id,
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
    }
    // Comfort: P tem 2 em estoque; M não tem; GG custa mais.
    const comfort = await prisma.product.create({
      data: {
        name: 'Conjunto Comfort',
        slug: 'comfort',
        price: 129.9,
        image: '/uploads/a.jpg',
        stock: 2,
        categoryId,
        variants: {
          create: Object.values(ProductSize).map((size) => ({
            size,
            stock: size === 'P' ? 2 : 0,
            priceCents: size === 'GG' ? 14990 : null,
          })),
        },
      },
      include: { variants: true },
    });
    comfortId = comfort.id;
    for (const variant of comfort.variants) variants[variant.size] = variant.id;
    blouseId = (
      await prisma.product.create({
        data: {
          name: 'Blusa',
          slug: 'blusa',
          price: 34.9,
          image: '/uploads/b.jpg',
          stock: 0,
          wholesaleEnabled: false,
          categoryId,
          variants: { create: [{ size: 'M', stock: 0 }] },
        },
        include: { variants: true },
      })
    ).id;
    variants.blouse = (
      await prisma.productVariant.findFirstOrThrow({
        where: { productId: blouseId },
      })
    ).id;
    await prisma.shippingRate.create({
      data: { name: 'PAC', method: 'pac', price: 15, minDays: 5, maxDays: 10, cepPrefix: '74' },
    });
    await prisma.coupon.create({
      data: {
        code: 'DEZ',
        discount: 10,
        maxUses: 100,
        expiresAt: new Date(Date.now() + 86400_000),
      },
    });
  });

  const add = (
    size: string,
    quantity: number,
    channel = 'WHOLESALE',
    who = customerId,
    productId = comfortId,
  ) =>
    request(server())
      .post('/cart/add')
      .set('Authorization', auth(who))
      .send({ customerId: who, productId, variantId: variants[size], quantity, channel });

  const cart = async (who = customerId) =>
    (await request(server()).get(`/cart/${who}`).set('Authorization', auth(who)).expect(200))
      .body as CartLine[];

  async function checkout(extra: Record<string, unknown> = {}, who = customerId) {
    const quote = await request(server()).post('/shipping/calculate').send({ cep: '74000-000' });
    const [{ deadline }] = quote.body as Array<{ deadline: string }>;
    return request(server())
      .post('/orders/checkout')
      .set('Authorization', auth(who))
      .send({
        checkoutKey: randomUUID(),
        customerId: who,
        addressId: addresses[who],
        shippingPrice: 15,
        shippingMethod: 'pac',
        shippingName: 'PAC',
        shippingDeadline: deadline,
        ...extra,
      });
  }

  type Placed = {
    id: string;
    total: number;
    subtotal: number;
    discount: number;
    channel: string;
    preparationMinDays: number;
    preparationMaxDays: number;
    items: Array<Record<string, unknown> & { price: number; quantity: number }>;
  };

  async function place(who = customerId, extra: Record<string, unknown> = {}) {
    const response = await checkout(extra, who);
    expect([response.status, response.body]).toEqual([201, expect.anything()]);
    return response.body as Placed;
  }

  async function payment(orderId: string) {
    const order = await prisma.order.findUniqueOrThrow({ where: { id: orderId } });
    return (
      await prisma.payment.create({
        data: { orderId, method: 'pix', status: 'pending', amount: order.total },
      })
    ).id;
  }

  const pay = async (orderId: string) => {
    const id = await payment(orderId);
    await lifecycle.applyPaymentStatus(id, 'paid');
    return id;
  };

  const stock = async (size: string) => {
    const row = await prisma.productVariant.findUniqueOrThrow({ where: { id: variants[size] } });
    return [row.stock, row.reservedStock];
  };

  const allocations = async (orderId: string) =>
    (
      await prisma.orderItem.findMany({
        where: { orderId },
        orderBy: { quantity: 'desc' },
      })
    ).map((item) => [item.size, item.quantity, item.allocatedQuantity]);

  const supplyList = async () =>
    (await request(server()).get('/admin/supply').set('Authorization', admin()).expect(200))
      .body as Array<{ id: string; pending: number; size: string; order: { id: string } }>;

  const allocate = (body: Record<string, unknown> = {}) =>
    request(server()).post('/admin/supply/allocate').set('Authorization', admin()).send(body);

  const addStock = async (size: string, quantity: number) => {
    await prisma.productVariant.update({
      where: { id: variants[size] },
      data: { stock: { increment: quantity } },
    });
    await prisma.product.update({
      where: { id: comfortId },
      data: { stock: { increment: quantity } },
    });
  };

  const sizeless = async (stockUnits: number) =>
    (
      await prisma.product.create({
        data: {
          name: 'Garrafa',
          slug: 'garrafa',
          price: 49.9,
          image: '/uploads/c.jpg',
          stock: stockUnits,
          categoryId,
        },
      })
    ).id;
  const addSizeless = (productId: string, quantity: number) =>
    request(server())
      .post('/cart/add')
      .set('Authorization', auth())
      .send({ customerId, productId, quantity, channel: 'RETAIL' });

  describe('preços', () => {
    it('atacado é R$ 25 a menos do preço do tamanho, calculado pela API', async () => {
      await add('P', 3).expect(201);
      await add('GG', 3).expect(201);
      const lines = await cart();
      expect(
        lines.map((line) => [line.unitPrice, line.retailPrice]).sort((a, b) => a[0] - b[0]),
      ).toEqual([
        [104.9, 129.9],
        [124.9, 149.9],
      ]);
      const order = await place();
      expect(order.subtotal).toBe(689.4);
      expect(order.total).toBe(704.4);
      expect(order.channel).toBe('WHOLESALE');
      const items = await prisma.orderItem.findMany({ orderBy: { price: 'asc' } });
      expect(items.map((item) => [item.price, item.discountCents, item.channel])).toEqual([
        [104.9, 2500, 'WHOLESALE'],
        [124.9, 2500, 'WHOLESALE'],
      ]);

      // Mudar preço ou regra depois não recalcula o pedido feito.
      await rules({ wholesaleDiscountCents: 5000 });
      await prisma.product.update({ where: { id: comfortId }, data: { price: 200 } });
      const history = await prisma.order.findUniqueOrThrow({ where: { id: order.id } });
      expect(history.total).toBe(704.4);
    });

    it('total adulterado ou desatualizado não cria pedido', async () => {
      await add('P', 6).expect(201);
      await checkout({ expectedTotal: 1 }).then((response) => expect(response.status).toBe(409));
      await request(server())
        .post('/cart/add')
        .set('Authorization', auth())
        .send({
          customerId,
          productId: comfortId,
          variantId: variants.P,
          quantity: 1,
          unitPrice: 1,
        })
        .expect(400);
      expect(await prisma.order.count()).toBe(0);
    });

    it('mínimo e desconto são configuráveis no painel e validados', async () => {
      const patch = (body: Record<string, unknown>) =>
        request(server())
          .get('/commerce')
          .then((current) =>
            request(server())
              .patch('/admin/commerce')
              .set('Authorization', admin())
              .send({
                expectedUpdatedAt: (current.body as { updatedAt: string }).updatedAt,
                ...body,
              }),
          );
      await request(server()).patch('/admin/commerce').send({ enabled: false }).expect(401);
      expect((await patch({ preparationMinDays: 5, preparationMaxDays: 2 })).status).toBe(400);
      expect((await patch({ wholesaleMinPieces: 0 })).status).toBe(400);
      expect((await patch({ wholesaleMinPieces: 3, wholesaleDiscountCents: 1000 })).status).toBe(
        200,
      );
      await add('M', 3).expect(201);
      expect((await cart())[0].unitPrice).toBe(119.9);
      await place();
      const open = await request(server()).get('/commerce').expect(200);
      expect(open.body).toMatchObject({ enabled: true, wholesaleMinPieces: 3 });
    });

    it('produto barato fora do atacado não entra, e o preço nunca chega a zero', async () => {
      await add('blouse', 6, 'WHOLESALE', customerId, blouseId).expect(400);
      await rules({ wholesaleDiscountCents: 20000 });
      await add('P', 6).expect(400);
      await add('P', 1, 'RETAIL').expect(201);
    });
  });

  describe('mínimo, sacola mista e cupom', () => {
    it('exige seis peças somando modelos e tamanhos, sem converter sozinho', async () => {
      await add('P', 2).expect(201);
      await add('M', 3).expect(201);
      const refused = await checkout();
      expect(refused.status).toBe(400);
      expect((refused.body as { message: string }).message).toContain('pelo menos 6');
      expect((await cart()).every((line) => line.channel === 'WHOLESALE')).toBe(true);
      await add('G', 1).expect(201);
      await place();
    });

    it('o mesmo tamanho fica em linhas separadas de varejo e atacado', async () => {
      await add('P', 6).expect(201);
      await add('P', 1, 'RETAIL').expect(201);
      await add('P', 1, 'RETAIL').expect(201);
      const lines = await cart();
      expect(lines.map((line) => [line.channel, line.quantity]).sort()).toEqual([
        ['RETAIL', 2],
        ['WHOLESALE', 6],
      ]);
      const order = await place(customerId, {
        couponCode: 'DEZ',
        expectedItems: lines.map((line) => ({
          productId: comfortId,
          variantId: line.variantId,
          quantity: line.quantity,
          channel: line.channel,
        })),
      });
      // Cupom só sobre as 2 peças de varejo (259,80).
      expect(order.discount).toBe(25.98);
      expect(order.channel).toBe('MIXED');
      expect(order.total).toBe(Number((6 * 104.9 + 259.8 - 25.98 + 15).toFixed(2)));
      expect(await cart()).toEqual([]);
    });

    it('cupom não vale em pedido só de atacado', async () => {
      await add('P', 6).expect(201);
      const refused = await checkout({ couponCode: 'DEZ' });
      expect(refused.status).toBe(400);
      expect(await prisma.coupon.findFirstOrThrow()).toMatchObject({ reserved: 0 });
    });

    it('converte para varejo somente quando o cliente pede', async () => {
      await add('P', 2).expect(201);
      await add('P', 1, 'RETAIL').expect(201);
      const response = await request(server())
        .post('/cart/retail')
        .set('Authorization', auth())
        .expect(201);
      expect(response.body).toEqual([
        expect.objectContaining({ channel: 'RETAIL', quantity: 3, unitPrice: 129.9 }),
      ]);
    });

    const batch = (items: Array<{ variantId?: string; quantity: number }>, operationId: string) =>
      request(server())
        .post('/cart/add-batch')
        .set('Authorization', auth())
        .send({ customerId, productId: comfortId, channel: 'WHOLESALE', operationId, items });
    const quantities = async () =>
      (await cart()).map((line) => line.quantity).sort((a, b) => a - b);

    it('grade inteira em uma operação, tudo ou nada, e o reenvio não soma de novo', async () => {
      const grid = [
        { variantId: variants.P, quantity: 3 },
        { variantId: variants.M, quantity: 2 },
        { variantId: variants.GG, quantity: 1 },
      ];
      const same = randomUUID();
      const responses = await Promise.all([
        batch(grid, same),
        batch(grid, same),
        batch(grid, same),
      ]);
      expect(responses.map((response) => response.status)).toEqual([201, 201, 201]);
      expect(await quantities()).toEqual([1, 2, 3]);
      // Resposta perdida: o mesmo pedido é reenviado depois.
      await batch(grid, same).expect(201);
      expect(await quantities()).toEqual([1, 2, 3]);

      const failed = randomUUID();
      const broken = [
        { variantId: variants.G, quantity: 1 },
        { variantId: variants.blouse, quantity: 1 },
      ];
      await batch(broken, failed).expect(400);
      expect(await cart()).toHaveLength(3);
      // A recusa não consome a identificação do envio.
      await batch([broken[0]], failed).expect(201);
      expect(await cart()).toHaveLength(4);
      await batch(
        [
          { variantId: variants.P, quantity: 1 },
          { variantId: variants.P, quantity: 1 },
        ],
        randomUUID(),
      ).expect(400);
    });

    it('duas compras intencionais iguais, até simultâneas, somam as duas', async () => {
      const grid = [{ variantId: variants.M, quantity: 2 }];
      const responses = await Promise.all([batch(grid, randomUUID()), batch(grid, randomUUID())]);
      expect(responses.map((response) => response.status)).toEqual([201, 201]);
      expect(await quantities()).toEqual([4]);
      const [line] = await cart();
      await Promise.all([
        request(server())
          .patch('/cart/update')
          .set('Authorization', auth())
          .send({ cartItemId: line.id, quantity: 7 })
          .expect(200),
        batch(grid, randomUUID()).expect(201),
      ]);
      // Em fila: alterar e depois somar (9), ou somar e depois alterar (7).
      expect([7, 9]).toContain((await quantities())[0]);
    });

    it('conversão acima do limite é recusada inteira, sem perder unidades', async () => {
      await add('P', 600).expect(201);
      await add('P', 500, 'RETAIL').expect(201);
      await add('M', 3).expect(201);
      const before = await cart();
      const convert = (body: Record<string, unknown> = {}) =>
        request(server()).post('/cart/retail').set('Authorization', auth()).send(body);
      const refused = await convert().expect(400);
      expect((refused.body as { message: string }).message).toContain('1100 peças');
      expect(await cart()).toEqual(before);

      const line = before.find((item) => item.channel === 'RETAIL')!;
      await request(server())
        .patch('/cart/update')
        .set('Authorization', auth())
        .send({ cartItemId: line.id, quantity: 399 })
        .expect(200);
      // Valor confirmado desatualizado: nada muda.
      await convert({ expectedRetailCents: 1 }).expect(409);
      expect(await cart()).toHaveLength(3);
      await convert({ expectedRetailCents: 603 * 12990 }).expect(201);
      expect((await cart()).map((item) => [item.channel, item.quantity]).sort()).toEqual([
        ['RETAIL', 3],
        ['RETAIL', 999],
      ]);
    });

    it('a conversão só alcança a sacola do cliente autenticado', async () => {
      await add('P', 6).expect(201);
      await add('M', 6, 'WHOLESALE', otherId).expect(201);
      await request(server())
        .post('/cart/retail')
        .set('Authorization', auth(otherId))
        .send({})
        .expect(201);
      expect((await cart()).map((line) => line.channel)).toEqual(['WHOLESALE']);
      await request(server()).post('/cart/retail').send({}).expect(401);
    });
  });

  describe('estoque e encomenda', () => {
    it('reserva só o que existe e baixa só o reservado, mesmo com aviso repetido', async () => {
      await add('P', 3).expect(201);
      await add('M', 3).expect(201);
      const order = await place();
      expect(await stock('P')).toEqual([2, 2]);
      expect(await stock('M')).toEqual([0, 0]);
      expect((await allocations(order.id)).sort()).toEqual([
        ['M', 3, 0],
        ['P', 3, 2],
      ]);
      expect(await supplyList()).toEqual([]);

      const paymentId = await pay(order.id);
      await lifecycle.applyPaymentStatus(paymentId, 'paid');
      await lifecycle.applyPaymentStatus(paymentId, 'failed');
      expect(await stock('P')).toEqual([0, 0]);
      expect((await supplyList()).map((item) => [item.size, item.pending]).sort()).toEqual([
        ['M', 3],
        ['P', 1],
      ]);
      const product = await prisma.product.findUniqueOrThrow({ where: { id: comfortId } });
      expect([product.stock, product.reservedStock]).toEqual([0, 0]);
    });

    it('pedidos simultâneos nunca reservam a mesma peça', async () => {
      await add('P', 2, 'RETAIL').expect(201);
      await add('P', 2, 'RETAIL', otherId).expect(201);
      const [first, second] = await Promise.all([place(customerId), place(otherId)]);
      const reserved = [...(await allocations(first.id)), ...(await allocations(second.id))]
        .map((row) => row[2])
        .sort();
      expect(reserved).toEqual([0, 2]);
      expect(await stock('P')).toEqual([2, 2]);
    });

    it('expiração devolve somente o que foi reservado', async () => {
      await add('P', 1, 'RETAIL', otherId).expect(201);
      const holder = await place(otherId);
      await add('P', 6).expect(201);
      const order = await place();
      expect(await stock('P')).toEqual([2, 2]);
      await prisma.order.update({
        where: { id: order.id },
        data: { reservationExpiresAt: new Date(Date.now() - 1000) },
      });
      expect(await lifecycle.releaseExpiredReservation(order.id)).toBe(true);
      expect(await lifecycle.releaseExpiredReservation(order.id)).toBe(false);
      expect(await stock('P')).toEqual([2, 1]);
      expect((await allocations(holder.id))[0][2]).toBe(1);
    });

    it('recusa mantém a reserva parcial para a nova tentativa', async () => {
      await add('P', 6).expect(201);
      const order = await place();
      const paymentId = await payment(order.id);
      await lifecycle.applyPaymentStatus(paymentId, 'failed');
      expect(await stock('P')).toEqual([2, 2]);
      await lifecycle.applyPaymentStatus(paymentId, 'paid');
      expect(await stock('P')).toEqual([0, 0]);
    });

    it('pedido anterior, sem o campo, continua baixando a quantidade inteira', async () => {
      await add('P', 2, 'RETAIL').expect(201);
      const order = await place();
      await prisma.orderItem.updateMany({ data: { allocatedQuantity: null } });
      await pay(order.id);
      expect(await stock('P')).toEqual([0, 0]);
      expect(await supplyList()).toEqual([]);
    });

    it('separa a mercadoria recebida para os pedidos pagos mais antigos, sem duplicar', async () => {
      await add('M', 4, 'RETAIL').expect(201);
      const older = await place(customerId);
      await add('M', 4, 'RETAIL', otherId).expect(201);
      const newer = await place(otherId);
      await add('M', 9, 'RETAIL').expect(201);
      const unpaid = await place(customerId);
      await pay(newer.id);
      await pay(older.id);
      await addStock('M', 5);

      const results = await Promise.all([allocate(), allocate(), allocate()]);
      expect(results.map((r) => r.status)).toEqual([200, 200, 200]);
      expect(results.reduce((sum, r) => sum + (r.body as { allocated: number }).allocated, 0)).toBe(
        5,
      );
      expect((await allocations(older.id))[0][2]).toBe(4);
      expect((await allocations(newer.id))[0][2]).toBe(1);
      expect((await allocations(unpaid.id))[0][2]).toBe(0);
      expect(await stock('M')).toEqual([0, 0]);
      expect((await supplyList()).map((item) => [item.order.id, item.pending])).toEqual([
        [newer.id, 3],
      ]);
    });

    it('nenhuma situação ou anotação encerra a pendência nem libera o envio', async () => {
      await add('M', 2, 'RETAIL').expect(201);
      const order = await place();
      await pay(order.id);
      const status = (next: string) =>
        request(server())
          .patch(`/admin/orders/${order.id}/status/${next}`)
          .set('Authorization', admin());
      await status('processing').expect(200);
      await status('shipped').expect(409);

      const [item] = await supplyList();
      const mark = (body: Record<string, unknown>) =>
        request(server())
          .patch(`/admin/supply/items/${item.id}`)
          .set('Authorization', admin())
          .send(body);
      await mark({ status: 'QUALQUER' }).expect(400);
      for (const next of ['SUPPLIER_CONFIRMED', 'RECEIVED', 'CONTACT_CUSTOMER']) {
        await mark({ status: next, note: 'cliente aceitou receber depois' }).expect(200);
      }
      await mark({ status: 'RESOLVED' }).expect(400);
      await mark({ status: 'RESOLVED', note: 'cliente aceitou receber depois' }).expect(409);
      expect((await supplyList()).map((line) => line.pending)).toEqual([2]);
      await status('shipped').expect(409);
      // Produto, preço e quantidade comprada permanecem.
      expect((await allocations(order.id))[0].slice(0, 2)).toEqual(['M', 2]);
    });

    it('produto de tamanho único é separado, com reserva, registro e sem duplicar', async () => {
      const bottle = await sizeless(1);
      await addSizeless(bottle, 4).expect(201);
      const order = await place();
      await pay(order.id);
      const row = () => prisma.product.findUniqueOrThrow({ where: { id: bottle } });
      expect([(await row()).stock, (await row()).reservedStock]).toEqual([0, 0]);
      expect((await supplyList()).map((item) => item.pending)).toEqual([3]);

      await prisma.product.update({ where: { id: bottle }, data: { stock: 5, reservedStock: 1 } });
      const results = await Promise.all([allocate(), allocate(), allocate()]);
      expect(results.reduce((sum, r) => sum + (r.body as { allocated: number }).allocated, 0)).toBe(
        3,
      );
      expect([(await row()).stock, (await row()).reservedStock]).toEqual([2, 1]);
      expect(await supplyList()).toEqual([]);
      const events = await prisma.supplyEvent.findMany();
      expect(events.map((event) => [event.status, event.quantity])).toEqual([['ALLOCATED', 3]]);
      await request(server())
        .patch(`/admin/orders/${order.id}/status/shipped`)
        .set('Authorization', admin())
        .expect(200);
    });

    it('não separa nem muda a situação de pedido sem pagamento ou cancelado', async () => {
      await add('M', 2, 'RETAIL').expect(201);
      const order = await place();
      await pay(order.id);
      const [item] = await supplyList();
      await prisma.order.update({ where: { id: order.id }, data: { status: 'canceled' } });
      await addStock('M', 2);
      expect((await allocate({ orderId: order.id })).body).toEqual({ allocated: 0 });
      await request(server())
        .patch(`/admin/supply/items/${item.id}`)
        .set('Authorization', admin())
        .send({ status: 'RECEIVED' })
        .expect(404);
      expect(await stock('M')).toEqual([2, 0]);
    });

    it('marca como atrasado só o pedido pago, pendente e fora do prazo', async () => {
      await add('M', 2, 'RETAIL').expect(201);
      const order = await place();
      await pay(order.id);
      const read = async () =>
        (
          await request(server())
            .get(`/admin/orders/${order.id}`)
            .set('Authorization', admin())
            .expect(200)
        ).body as { overdue: boolean; dueAt: string; paidAt: string };
      expect((await read()).overdue).toBe(false);
      await prisma.order.update({
        where: { id: order.id },
        data: { paidAt: new Date('2026-12-18T12:00:00Z') },
      });
      // Sexta às 9h em Brasília: três dias úteis terminam na quarta, dia 23.
      expect((await read()).dueAt).toBe('2026-12-24T02:59:59.999Z');
      await prisma.order.update({
        where: { id: order.id },
        data: { paidAt: new Date('2026-01-05T12:00:00Z') },
      });
      expect((await read()).overdue).toBe(true);
      expect((await supplyList())[0]).toEqual(expect.objectContaining({ pending: 2 }));
      await addStock('M', 2);
      await allocate().expect(200);
      expect((await read()).overdue).toBe(false);
    });

    it('prazo, desconto ou mínimo alterados durante a compra pedem nova confirmação', async () => {
      await add('P', 6).expect(201);
      const expected = {
        expectedPreparationMinDays: 2,
        expectedPreparationMaxDays: 3,
        expectedTotal: 644.4,
      };
      await rules({ preparationMaxDays: 7 });
      expect((await checkout(expected)).status).toBe(409);
      await rules({ preparationMaxDays: 3, wholesaleDiscountCents: 2000 });
      expect((await checkout(expected)).status).toBe(409);
      await rules({ wholesaleDiscountCents: 2500, wholesaleMinPieces: 8 });
      expect((await checkout(expected)).status).toBe(400);
      await rules({ wholesaleMinPieces: 6 });
      await prisma.product.update({ where: { id: comfortId }, data: { price: 139.9 } });
      expect((await checkout(expected)).status).toBe(409);
      expect(await prisma.order.count()).toBe(0);
      expect(await cart()).toHaveLength(1);
    });

    it('configurações do painel: tela antiga e valor vazio não sobrescrevem', async () => {
      const read = async () =>
        (await request(server()).get('/commerce').expect(200)).body as { updatedAt: string };
      const save = (body: Record<string, unknown>) =>
        request(server()).patch('/admin/commerce').set('Authorization', admin()).send(body);
      const stale = (await read()).updatedAt;
      await save({ expectedUpdatedAt: stale, wholesaleDiscountCents: 3000 }).expect(200);
      await save({ expectedUpdatedAt: stale, wholesaleMinPieces: 10 }).expect(409);
      const fresh = (await read()).updatedAt;
      await save({ expectedUpdatedAt: fresh, wholesaleDiscountCents: null }).expect(400);
      await save({ wholesaleDiscountCents: 1000 }).expect(400);
      expect(await prisma.commerceSettings.findUniqueOrThrow({ where: { id: 1 } })).toEqual(
        expect.objectContaining({ wholesaleDiscountCents: 3000, wholesaleMinPieces: 6 }),
      );
    });

    it('desligado, vende só o que há em estoque e não aceita atacado', async () => {
      await rules({ enabled: false });
      await add('P', 6).expect(400);
      await add('M', 1, 'RETAIL').expect(400);
      await add('P', 3, 'RETAIL').expect(400);
      await add('P', 2, 'RETAIL').expect(201);
      const order = await place();
      expect((await allocations(order.id))[0][2]).toBe(2);
      expect(order.channel).toBe('RETAIL');
    });
  });

  describe('o que a loja recebe', () => {
    const forbidden =
      /reservedStock|allocatedQuantity|supplyStatus|supplyEvents|priceCents|onDemand/;

    it('não informa quantidades nem dados internos em nenhuma resposta', async () => {
      const list = await request(server()).get('/products').expect(200);
      const one = await request(server()).get('/products/comfort').expect(200);
      const found = await request(server()).get('/search?q=comfort');
      await add('P', 6).expect(201);
      const lines = await cart();
      const order = await place();
      await pay(order.id);
      const history = await request(server())
        .get(`/orders/${customerId}`)
        .set('Authorization', auth())
        .expect(200);
      const profile = await request(server())
        .get(`/customer/${customerId}/orders`)
        .set('Authorization', auth())
        .expect(200);
      const bodies = JSON.stringify([
        list.body,
        one.body,
        found.body,
        lines,
        order,
        history.body,
        profile.body,
      ]);
      expect(bodies).not.toMatch(forbidden);
      const comfort = one.body as { variants: Array<{ size: string; stock: number }> };
      expect(comfort.variants.map((variant) => variant.size)).toEqual(['PP', 'P', 'M', 'G', 'GG']);
      expect(new Set(comfort.variants.map((variant) => variant.stock))).toEqual(new Set([1]));
      expect(order).toMatchObject({ preparationMinDays: 2, preparationMaxDays: 3 });
    });

    it('produto ou tamanho desativado some e não pode ser comprado', async () => {
      await add('G', 1, 'RETAIL').expect(201);
      await prisma.productVariant.update({ where: { id: variants.G }, data: { active: false } });
      const one = await request(server()).get('/products/comfort').expect(200);
      expect(JSON.stringify(one.body)).not.toContain(variants.G);
      await add('G', 1, 'RETAIL').expect(400);
      expect((await checkout()).status).toBe(400);

      await prisma.product.update({ where: { id: comfortId }, data: { active: false } });
      const list = await request(server()).get('/products').expect(200);
      expect((list.body as Array<{ id: string }>).map((p) => p.id)).toEqual([blouseId]);
      await add('P', 1, 'RETAIL').expect(400);
    });

    it('produto novo nasce com a grade completa ou declarado como tamanho único', async () => {
      const create = (body: Record<string, unknown>) =>
        request(server())
          .post('/admin/products')
          .set('Authorization', admin())
          .send({
            name: `Novo ${randomUUID()}`,
            slug: 'novo',
            price: 80,
            image: '/uploads/n.jpg',
            stock: 0,
            categoryId,
            ...body,
          });
      await create({}).expect(400);
      const clothing = await create({ variants: [{ size: 'M', stock: 1 }] }).expect(201);
      expect(
        (clothing.body as { variants: { size: string }[] }).variants.map((v) => v.size).sort(),
      ).toEqual(['G', 'GG', 'M', 'P', 'PP']);
      const accessory = await create({ singleSize: true, stock: 3 }).expect(201);
      const { id } = accessory.body as { id: string };
      expect((accessory.body as { variants: unknown[] }).variants).toEqual([]);

      // Edição que transforma em roupa completa a grade.
      await request(server())
        .patch(`/admin/products/${id}`)
        .set('Authorization', admin())
        .send({ variants: [{ size: 'P', stock: 3 }], removedVariants: [], expectedStock: 3 })
        .expect(200);
      expect(await prisma.productVariant.count({ where: { productId: id } })).toBe(5);
    });

    it('não cria grade em produto com pedido sem tamanho ainda pendente', async () => {
      const bottle = await sizeless(0);
      await addSizeless(bottle, 1).expect(201);
      await pay((await place()).id);
      await request(server())
        .patch(`/admin/products/${bottle}`)
        .set('Authorization', admin())
        .send({ variants: [{ size: 'P', stock: 0 }], removedVariants: [], expectedStock: 0 })
        .expect(400);
    });

    it('edição concorrente não regrava preço nem situação antigos', async () => {
      const save = (body: Record<string, unknown>) =>
        request(server())
          .patch(`/admin/products/${comfortId}`)
          .set('Authorization', admin())
          .send(body);
      await save({ price: 139.9, expectedPrice: 129.9 }).expect(200);
      // Tela antiga que não mexeu no preço: nada é regravado.
      await save({ name: 'Conjunto Comfort 2', price: 129.9, expectedPrice: 129.9 }).expect(200);
      // Tela antiga que mudou o preço: recusada inteira.
      await save({ name: 'Outro', price: 150, expectedPrice: 129.9 }).expect(409);
      const size = (price: number | null, expectedPrice: number | null) =>
        save({ variantSettings: [{ size: 'M', price, expectedPrice }] });
      await size(99.9, null).expect(200);
      await size(89.9, null).expect(409);
      await size(null, null).expect(200);
      const product = await prisma.product.findUniqueOrThrow({
        where: { id: comfortId },
        include: { variants: true },
      });
      expect([product.price, product.name]).toEqual([139.9, 'Conjunto Comfort 2']);
      expect(product.variants.find((v) => v.size === 'M')?.priceCents).toBe(9990);
    });

    it('desligado, informa o estoque livre como antes; ligado, nenhuma quantidade', async () => {
      const read = async () =>
        (
          (await request(server()).get('/products').expect(200)).body as Array<{
            id: string;
            stock: number;
            available: boolean;
            maxQuantity: number | null;
          }>
        ).find((item) => item.id === comfortId)!;
      expect(await read()).toEqual(
        expect.objectContaining({ available: true, maxQuantity: null, stock: 1 }),
      );
      await rules({ enabled: false });
      expect(await read()).toEqual(
        expect.objectContaining({ available: true, maxQuantity: 2, stock: 2 }),
      );
    });

    it('painel grava preço por tamanho, atacado e grade completa sem tocar no estoque', async () => {
      const created = await request(server())
        .post('/admin/products')
        .set('Authorization', admin())
        .send({
          name: 'Macacão',
          slug: 'macacao',
          price: 100,
          image: '/uploads/c.jpg',
          stock: 0,
          categoryId,
          variants: [{ size: 'M', stock: 4 }],
          variantSettings: [{ size: 'GG', price: 119.9 }],
        })
        .expect(201);
      const body = created.body as {
        id: string;
        stock: number;
        variants: Array<{ size: string; stock: number; priceCents: number | null }>;
      };
      expect(body.variants).toHaveLength(5);
      expect(body.stock).toBe(4);
      expect(body.variants.find((v) => v.size === 'GG')!.priceCents).toBe(11990);

      await request(server())
        .patch(`/admin/products/${body.id}`)
        .set('Authorization', admin())
        .send({
          wholesaleEnabled: false,
          variantSettings: [
            { size: 'GG', price: null },
            { size: 'PP', active: false },
          ],
        })
        .expect(200);
      const after = await prisma.product.findUniqueOrThrow({
        where: { id: body.id },
        include: { variants: true },
      });
      expect(after.wholesaleEnabled).toBe(false);
      expect(after.variants.find((v) => v.size === 'GG')!.priceCents).toBeNull();
      expect(after.variants.find((v) => v.size === 'PP')!.active).toBe(false);
      expect(after.variants.find((v) => v.size === 'M')!.stock).toBe(4);
    });
  });
});
