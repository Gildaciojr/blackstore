/**
 * Refinamentos das Fases 04 e 05 com PostgreSQL real. Apaga tabelas: só roda no banco criado
 * por test/support/provision-disposable-db.sh. Use `jest --runInBand` com o banco.
 */
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from '@jest/globals';
import { randomUUID } from 'crypto';
import * as jwt from 'jsonwebtoken';
import { Client } from 'pg';
import { Server } from 'http';
import request from 'supertest';

import { AddressModule } from '../address/address.module';
import { CartModule } from '../cart/cart.module';
import { PrismaService } from '../prisma/prisma.service';
import { ShippingModule } from '../shipping/shipping.module';
import { OrdersModule } from './orders.module';
import {
  assertDisposableConnection,
  readDisposableTarget,
  type DisposableTarget,
} from '../../test/support/disposable-database';

const databaseUrl = process.env.TEST_DATABASE_URL;
const suite = databaseUrl ? describe : describe.skip;

suite('Integridade da sacola, do pedido e dos endereços com PostgreSQL real', () => {
  const env = ['DATABASE_URL', 'JWT_SECRET', 'ADMIN_JWT_SECRET'] as const;
  const saved = env.map((key) => [key, process.env[key]] as const);
  let app: INestApplication;
  let prisma: PrismaService;
  let target: DisposableTarget;
  let customerId: string;
  let addressId: string;
  let bottleId: string;

  const server = () => app.getHttpServer() as Server;
  const auth = () => `Bearer ${jwt.sign({ userId: customerId }, 'int-customer-secret')}`;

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
      imports: [AddressModule, CartModule, OrdersModule, ShippingModule],
    }).compile();
    app = moduleRef.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    await app.init();
    prisma = app.get(PrismaService, { strict: false });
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
          stock: 9,
          categoryId: category.id,
        },
      })
    ).id;
    await prisma.shippingRate.create({
      data: { name: 'PAC', method: 'pac', price: 15, minDays: 5, maxDays: 10, cepPrefix: '74' },
    });
  });

  const add = (quantity: number, targetQuantity?: number) =>
    request(server())
      .post('/cart/add')
      .set('Authorization', auth())
      .send({ customerId, productId: bottleId, quantity, targetQuantity });

  const quantities = async () =>
    (await prisma.cartItem.findMany({ where: { customerId } })).map((item) => item.quantity);

  async function checkout(extra: Record<string, unknown> = {}, checkoutKey = randomUUID()) {
    const quote = await request(server()).post('/shipping/calculate').send({ cep: '74000-000' });
    const [{ deadline }] = quote.body as Array<{ deadline: string }>;
    return request(server())
      .post('/orders/checkout')
      .set('Authorization', auth())
      .send({
        checkoutKey,
        customerId,
        addressId,
        shippingPrice: 15,
        shippingMethod: 'pac',
        shippingName: 'PAC',
        shippingDeadline: deadline,
        ...extra,
      });
  }

  const addressBody = {
    name: 'Casa',
    street: 'Rua 2',
    number: '20',
    district: 'Centro',
    city: 'Cidade',
    state: 'GO',
    zipCode: '74100000',
  };

  describe('reenvio da sacola', () => {
    it('reenviar a mesma quantidade alvo não soma de novo', async () => {
      await add(2, 2).expect(201);
      await add(2, 2).expect(201);
      await add(2, 2).expect(201);
      expect(await quantities()).toEqual([2]);
    });

    it('envios simultâneos da mesma quantidade alvo resultam em uma só linha', async () => {
      const responses = await Promise.all([add(3, 3), add(3, 3), add(3, 3), add(3, 3)]);
      expect(responses.map((response) => response.status)).toEqual([201, 201, 201, 201]);
      expect(await quantities()).toEqual([3]);
    });

    it('sem quantidade alvo continua somando, como antes', async () => {
      await add(1).expect(201);
      await add(1).expect(201);
      expect(await quantities()).toEqual([2]);
    });

    it('a quantidade alvo nunca reduz o que já está na conta', async () => {
      await add(4).expect(201);
      await add(1, 2).expect(201);
      expect(await quantities()).toEqual([4]);
    });
  });

  describe('pedido igual ao que a tela mostra', () => {
    const expected = (quantity: number) => [{ productId: bottleId, quantity }];

    it.each([
      ['quantidade', { expectedItems: [{ productId: randomUUID(), quantity: 2 }] }],
      ['total', { expectedTotal: 100 }],
      ['um centavo a menos', { expectedTotal: 214.59 }],
      ['um centavo a mais', { expectedTotal: 214.61 }],
    ])('recusa divergência de %s sem criar pedido nem reservar estoque', async (_, extra) => {
      await add(2).expect(201);
      const response = await checkout(extra);

      expect(response.status).toBe(409);
      expect((response.body as { message: string }).message).toContain('Sua sacola mudou');
      expect(await prisma.order.count()).toBe(0);
      expect(
        (await prisma.product.findUniqueOrThrow({ where: { id: bottleId } })).reservedStock,
      ).toBe(0);
      expect(await quantities()).toEqual([2]);
    });

    it('recusa total com fração de centavo', async () => {
      await add(2).expect(201);
      expect((await checkout({ expectedTotal: 214.604 })).status).toBe(400);
      expect(await prisma.order.count()).toBe(0);
    });

    it('cupom: o total calculado como na tela confere ao centavo', async () => {
      await prisma.product.update({ where: { id: bottleId }, data: { price: 33.35 } });
      await prisma.coupon.create({
        data: {
          code: 'CENTAVO',
          discount: 15,
          maxUses: 5,
          expiresAt: new Date(Date.now() + 86_400_000),
        },
      });
      await add(3).expect(201);

      // Mesmas operações da sacola da loja.
      const subtotal = Number((33.35 * 3).toFixed(2));
      const discount = Number((subtotal * (15 / 100)).toFixed(2));
      const expectedTotal = Number((subtotal - discount + 15).toFixed(2));

      expect((await checkout({ couponCode: 'CENTAVO', expectedTotal })).status).toBe(201);
    });

    // Corpos exatamente como a loja publicada antes envia: sem os campos novos.
    it('a loja anterior continua comprando com a API nova', async () => {
      await request(server())
        .post('/cart/add')
        .set('Authorization', auth())
        .send({ productId: bottleId, quantity: 1, customerId, variantId: null, size: null })
        .expect(201);
      const response = await checkout();
      expect(response.status).toBe(201);
      expect(await prisma.order.count()).toBe(1);
    });

    it('item acrescentado em outra aba impede o pedido antigo', async () => {
      await add(1).expect(201);
      await add(1).expect(201);
      const response = await checkout({ expectedItems: expected(1), expectedTotal: 114.8 });
      expect(response.status).toBe(409);
    });

    it('cria quando confere e a repetição com a mesma chave devolve o mesmo pedido', async () => {
      await add(2).expect(201);
      const key = randomUUID();
      const body = { expectedItems: expected(2), expectedTotal: 214.6 };
      const first = await checkout(body, key);
      const second = await checkout(body, key);

      expect(first.status).toBe(201);
      expect(second.status).toBe(201);
      expect((second.body as { id: string }).id).toBe((first.body as { id: string }).id);
      expect(await prisma.order.count()).toBe(1);
    });

    it('cliques simultâneos criam um único pedido', async () => {
      await add(1).expect(201);
      const key = randomUUID();
      await Promise.all([checkout({}, key), checkout({}, key), checkout({}, key)]);
      expect(await prisma.order.count()).toBe(1);
      expect(
        (await prisma.product.findUniqueOrThrow({ where: { id: bottleId } })).reservedStock,
      ).toBe(1);
    });
  });

  describe('endereço usado em pedido', () => {
    async function orderWithAddress() {
      await add(1).expect(201);
      const response = await checkout();
      expect(response.status).toBe(201);
      return (response.body as { id: string }).id;
    }

    const orderAddress = async (id: string) =>
      (await prisma.order.findUniqueOrThrow({ where: { id }, include: { address: true } })).address;

    const list = async () =>
      (
        await request(server())
          .get(`/address/${customerId}`)
          .set('Authorization', auth())
          .expect(200)
      ).body as Array<{ id: string; street: string }>;

    it('editar cria um endereço novo e mantém o do pedido', async () => {
      const orderId = await orderWithAddress();
      const updated = await request(server())
        .patch(`/address/${addressId}`)
        .set('Authorization', auth())
        .send(addressBody)
        .expect(200);

      expect((updated.body as { id: string }).id).not.toBe(addressId);
      expect((await orderAddress(orderId))?.street).toBe('Rua 1');
      expect((await list()).map((address) => address.street)).toEqual(['Rua 2']);
    });

    it('excluir esconde da conta e mantém o do pedido', async () => {
      const orderId = await orderWithAddress();
      await request(server())
        .delete(`/address/${addressId}`)
        .set('Authorization', auth())
        .expect(200);

      expect((await orderAddress(orderId))?.street).toBe('Rua 1');
      expect(await list()).toEqual([]);
    });

    it('endereço arquivado não recebe pedido novo nem volta a ser editado', async () => {
      await orderWithAddress();
      await request(server())
        .delete(`/address/${addressId}`)
        .set('Authorization', auth())
        .expect(200);

      await add(1).expect(201);
      expect((await checkout()).status).toBeGreaterThanOrEqual(400);
      await request(server())
        .patch(`/address/${addressId}`)
        .set('Authorization', auth())
        .send(addressBody)
        .expect(404);
      expect(await prisma.order.count()).toBe(1);
    });

    it('sem pedido, editar e excluir continuam como antes', async () => {
      const updated = await request(server())
        .patch(`/address/${addressId}`)
        .set('Authorization', auth())
        .send(addressBody)
        .expect(200);
      expect((updated.body as { id: string }).id).toBe(addressId);
      await request(server())
        .delete(`/address/${addressId}`)
        .set('Authorization', auth())
        .expect(200);
      expect(await prisma.address.count()).toBe(0);
    });
  });
});
