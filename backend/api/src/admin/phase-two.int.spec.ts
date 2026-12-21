/**
 * Integração com PostgreSQL real. Apaga tabelas: só roda no banco criado por
 * test/support/provision-disposable-db.sh, conferido antes de cada limpeza.
 */
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from '@jest/globals';
import { ProductSize } from '@prisma/client';
import * as jwt from 'jsonwebtoken';
import { randomUUID } from 'crypto';
import { Client } from 'pg';
import { Server } from 'http';
import request from 'supertest';

import { OrderLifecycleService } from '../orders/order-lifecycle.service';
import { OrdersModule } from '../orders/orders.module';
import { PrismaService } from '../prisma/prisma.service';
import { ProductsModule } from '../products/products.module';
import { ShippingModule } from '../shipping/shipping.module';
import { AdminModule } from './admin.module';
import {
  assertDisposableConnection,
  readDisposableTarget,
  type DisposableTarget,
} from '../../test/support/disposable-database';

const databaseUrl = process.env.TEST_DATABASE_URL;
const suite = databaseUrl ? describe : describe.skip;

type Quote = { name: string; method: string; price: number; deadline: string };
type AdminVariant = { id: string; size: ProductSize; stock: number; reservedStock: number };
type AdminProduct = {
  id: string;
  stock: number;
  reservedStock: number;
  variants: AdminVariant[];
};

suite('Fase 02 com PostgreSQL real', () => {
  const saved = {
    DATABASE_URL: process.env.DATABASE_URL,
    JWT_SECRET: process.env.JWT_SECRET,
    ADMIN_JWT_SECRET: process.env.ADMIN_JWT_SECRET,
  };
  let app: INestApplication;
  let prisma: PrismaService;
  let customerId: string;
  let addressId: string;
  let categoryId: string;
  let shirtId: string;
  let bottleId: string;
  let variantM: string;

  const server = () => app.getHttpServer() as Server;
  const admin = () => `Bearer ${jwt.sign({ role: 'admin' }, 'int-admin-secret')}`;
  const customer = (id = customerId) => `Bearer ${jwt.sign({ userId: id }, 'int-customer-secret')}`;

  let target: DisposableTarget;

  const assertDisposable = () =>
    assertDisposableConnection(
      (sql) => prisma.$queryRawUnsafe<Record<string, unknown>[]>(sql),
      target,
    );

  beforeAll(async () => {
    // Nada é carregado nem escrito antes de o alvo ser aprovado.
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
      imports: [AdminModule, OrdersModule, ShippingModule, ProductsModule],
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

    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  beforeEach(async () => {
    await assertDisposable();
    await prisma.$executeRawUnsafe(
      'TRUNCATE "PaymentLog","Payment","OrderItem","Order","CartItem","Address","Customer",' +
        '"WeeklyBestSeller","HomeSectionItem","LookbookItem","Media","ProductVariant",' +
        '"Product","Category","Coupon","ShippingRate" CASCADE',
    );

    categoryId = (await prisma.category.create({ data: { name: 'Fitness', slug: 'fitness' } })).id;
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
    addressId = (await createAddress(customerId, '74000-000')).id;

    const shirt = await prisma.product.create({
      data: {
        name: 'Camiseta',
        slug: 'camiseta',
        price: 100.1,
        image: '/uploads/products/a.jpg',
        stock: 10,
        categoryId,
        variants: {
          create: [
            { size: 'M', stock: 5 },
            { size: 'G', stock: 5 },
          ],
        },
      },
      include: { variants: true },
    });
    shirtId = shirt.id;
    variantM = shirt.variants.find((variant) => variant.size === 'M')!.id;

    bottleId = (
      await prisma.product.create({
        data: {
          name: 'Garrafa',
          slug: 'garrafa',
          price: 49.9,
          image: '/uploads/products/b.jpg',
          stock: 5,
          categoryId,
        },
      })
    ).id;

    await prisma.shippingRate.createMany({
      data: [
        { name: 'PAC', method: 'pac', price: 15, minDays: 5, maxDays: 10, cepPrefix: '74' },
        { name: 'SEDEX', method: 'sedex', price: 25.5, minDays: 2, maxDays: 5, cepPrefix: '74' },
        { name: 'Nacional', method: 'nacional', price: 32.9, minDays: 8, maxDays: 14 },
      ],
    });
  });

  function createAddress(owner: string, zipCode: string) {
    return prisma.address.create({
      data: {
        customerId: owner,
        name: 'Casa',
        street: 'Rua 1',
        number: '1',
        district: 'Centro',
        city: 'Cidade',
        state: 'GO',
        zipCode,
      },
    });
  }

  function addToCart(productId: string, quantity = 1, variantId?: string, owner = customerId) {
    return prisma.cartItem.create({
      data: {
        customerId: owner,
        productId,
        quantity,
        variantId,
        size: variantId ? 'M' : null,
      },
    });
  }

  async function quote(cep: string): Promise<Quote[]> {
    const response = await request(server()).post('/shipping/calculate').send({ cep }).expect(201);
    return response.body as Quote[];
  }

  function checkout(
    chosen: Quote,
    extra: { addressId?: string; couponCode?: string; checkoutKey?: string } = {},
    owner = customerId,
  ) {
    return request(server())
      .post('/orders/checkout')
      .set('Authorization', customer(owner))
      .send({
        checkoutKey: extra.checkoutKey ?? randomUUID(),
        customerId: owner,
        addressId: extra.addressId ?? addressId,
        shippingPrice: chosen.price,
        shippingMethod: chosen.method,
        shippingName: chosen.name,
        shippingDeadline: chosen.deadline,
        couponCode: extra.couponCode,
      });
  }

  async function method(cep: string, name: string): Promise<Quote> {
    return (await quote(cep)).find((option) => option.method === name)!;
  }

  async function expectNothingChanged(cartItems: number) {
    expect(await prisma.order.count()).toBe(0);
    expect(await prisma.cartItem.count()).toBe(cartItems);
    const products = await prisma.product.findMany();
    const variants = await prisma.productVariant.findMany();
    expect(products.every((item) => item.reservedStock === 0)).toBe(true);
    expect(variants.every((item) => item.reservedStock === 0)).toBe(true);
    expect((await prisma.coupon.findMany()).every((item) => item.reserved === 0)).toBe(true);
  }

  describe('P0-03 frete', () => {
    it.each([
      ['74000-000', 'pac', 15],
      ['74000-000', 'sedex', 25.5],
      ['74000-000', 'nacional', 32.9],
      ['01000-000', 'nacional', 32.9],
    ])('CEP %s aceita %s e grava o valor oficial', async (zipCode, name, price) => {
      const address = await createAddress(customerId, zipCode);
      await addToCart(bottleId, 2);

      const response = await checkout(await method(zipCode, name), {
        addressId: address.id,
      }).expect(201);

      expect(response.body).toMatchObject({ shippingPrice: price, subtotal: 99.8 });
      expect(response.body.total).toBe(Math.round((99.8 + price) * 100) / 100);
    });

    it('usa as opções fixas quando não há regra cadastrada', async () => {
      await prisma.shippingRate.deleteMany();
      await addToCart(bottleId);

      const response = await checkout(await method('74000-000', 'express')).expect(201);

      expect(response.body).toMatchObject({ shippingPrice: 39.9, total: 89.8 });
    });

    it('mantém subtotal, desconto, frete e total coerentes com cupom', async () => {
      await prisma.coupon.create({
        data: { code: 'DEZ', discount: 10, maxUses: 1, expiresAt: new Date('2099-01-01') },
      });
      await addToCart(shirtId, 3, variantM);

      const response = await checkout(await method('74000-000', 'sedex'), {
        couponCode: 'dez',
      }).expect(201);

      // 3 x 100,10 = 300,30; 10% = 30,03
      expect(response.body).toMatchObject({
        discount: 30.03,
        subtotal: 270.27,
        shippingPrice: 25.5,
        total: 295.77,
      });
    });

    it.each<[string, Partial<Quote>, number]>([
      ['preço zero', { price: 0 }, 409],
      ['preço menor', { price: 1 }, 409],
      ['preço maior', { price: 999 }, 409],
      ['prazo alterado', { deadline: '1 dia' }, 409],
      ['nome alterado', { name: 'Grátis' }, 409],
      ['método inventado', { method: 'teletransporte' }, 400],
      ['preço negativo', { price: -5 }, 400],
    ])('recusa %s sem criar pedido nem mexer no carrinho', async (_, change, status) => {
      await addToCart(shirtId, 1, variantM);

      await checkout({ ...(await method('74000-000', 'pac')), ...change }).expect(status);

      await expectNothingChanged(1);
    });

    it('recusa método regional em endereço de outra região', async () => {
      const far = await createAddress(customerId, '01000-000');
      await addToCart(bottleId);

      const response = await checkout(await method('74000-000', 'pac'), {
        addressId: far.id,
      }).expect(400);

      expect(response.body.message).toContain('Atualize a seleção de frete');
      await expectNothingChanged(1);
    });

    it('recusa valor desatualizado após mudança na tabela', async () => {
      const old = await method('74000-000', 'pac');
      await prisma.shippingRate.updateMany({ where: { method: 'pac' }, data: { price: 18 } });
      await addToCart(bottleId);

      await checkout(old).expect(409);
      await expectNothingChanged(1);
      await checkout(await method('74000-000', 'pac')).expect(201);
    });

    it('recusa endereço de outro cliente', async () => {
      const other = await prisma.customer.create({
        data: { name: 'B', surname: 'B', email: 'b@lab.test', password: 'x' },
      });
      const foreign = await createAddress(other.id, '74000-000');
      await addToCart(bottleId);

      await checkout(await method('74000-000', 'pac'), { addressId: foreign.id }).expect(400);
      await expectNothingChanged(1);
    });

    it('não cria pedido quando a tabela de frete está indisponível', async () => {
      const chosen = await method('74000-000', 'pac');
      await addToCart(bottleId);
      await prisma.$executeRawUnsafe('ALTER TABLE "ShippingRate" RENAME TO "ShippingRateOff"');

      try {
        await checkout(chosen).expect(500);
        await expectNothingChanged(1);
      } finally {
        await prisma.$executeRawUnsafe('ALTER TABLE "ShippingRateOff" RENAME TO "ShippingRate"');
      }
    });

    it('repete o pedido da mesma chave mesmo que o frete mude depois', async () => {
      const chosen = await method('74000-000', 'pac');
      const checkoutKey = randomUUID();
      await addToCart(bottleId);
      const first = await checkout(chosen, { checkoutKey }).expect(201);
      await prisma.shippingRate.updateMany({ data: { price: 99 } });

      const again = await checkout(chosen, { checkoutKey }).expect(201);

      expect(again.body.id).toBe(first.body.id);
      expect(await prisma.order.count()).toBe(1);
    });
  });

  async function adminProduct(id: string): Promise<AdminProduct> {
    const response = await request(server())
      .get('/admin/products')
      .set('Authorization', admin())
      .expect(200);
    return (response.body as AdminProduct[]).find((product) => product.id === id)!;
  }

  function edit(id: string, body: object) {
    return request(server())
      .patch(`/admin/products/${id}`)
      .set('Authorization', admin())
      .send(body);
  }

  const quantities = async () => ({
    products: (await prisma.product.findMany({ orderBy: { id: 'asc' } })).map((item) => [
      item.id,
      item.stock,
      item.reservedStock,
    ]),
    variants: (await prisma.productVariant.findMany({ orderBy: { id: 'asc' } })).map((item) => [
      item.id,
      item.stock,
      item.reservedStock,
    ]),
  });

  async function reserve(productId: string, quantity: number, variantId?: string) {
    await addToCart(productId, quantity, variantId);
    const response = await checkout(await method('74000-000', 'pac')).expect(201);
    return response.body.id as string;
  }

  async function pay(orderId: string) {
    const payment = await prisma.payment.create({
      data: { orderId, method: 'pix', status: 'pending', amount: 1 },
    });
    await new OrderLifecycleService(prisma).applyPaymentStatus(payment.id, 'paid');
  }

  describe('P0-06 estoque', () => {
    it('a leitura admin separa físico e reservado; a pública mostra o disponível', async () => {
      await reserve(shirtId, 2, variantM);

      const physical = await adminProduct(shirtId);
      const open = await request(server()).get('/products/camiseta').expect(200);

      expect(physical).toMatchObject({ stock: 10, reservedStock: 2 });
      expect(open.body.stock).toBe(8);
      await request(server()).get('/admin/products').expect(401);
    });

    it('editar nome, descrição, preço e imagens não altera quantidades', async () => {
      await reserve(shirtId, 2, variantM);
      await reserve(bottleId, 1);
      const before = await quantities();

      for (const id of [shirtId, bottleId]) {
        await edit(id, {
          name: `Novo ${id}`,
          description: 'texto',
          price: 120,
          image: '/uploads/products/c.jpg',
          medias: ['/uploads/products/c.jpg'],
        }).expect(200);
      }

      expect(await quantities()).toEqual(before);
    });

    it('estoque igual ao lido não é regravado, mesmo após uma venda no intervalo', async () => {
      const orderId = await reserve(shirtId, 2, variantM);
      const loaded = await adminProduct(shirtId);
      const bottleOrder = await reserve(bottleId, 1);
      await pay(orderId);
      await pay(bottleOrder);
      const before = await quantities();

      await edit(shirtId, {
        removedVariants: [],
        variants: loaded.variants.map(({ size, stock }) => ({
          size,
          stock,
          expectedStock: stock,
        })),
      }).expect(200);
      await edit(bottleId, { stock: 5, expectedStock: 5 }).expect(200);

      expect(await quantities()).toEqual(before);
      expect((await adminProduct(shirtId)).stock).toBe(8);
    });

    it('recusa alteração feita sobre uma leitura antiga', async () => {
      const orderId = await reserve(shirtId, 2, variantM);
      await pay(orderId);
      const before = await quantities();

      await edit(shirtId, {
        removedVariants: [],
        variants: [
          { size: 'M', stock: 7, expectedStock: 5 },
          { size: 'G', stock: 5, expectedStock: 5 },
        ],
      }).expect(409);

      expect(await quantities()).toEqual(before);
    });

    it('altera só o tamanho editado e preserva os identificadores', async () => {
      await reserve(shirtId, 2, variantM);
      const before = await adminProduct(shirtId);

      await edit(shirtId, {
        removedVariants: [],
        variants: [
          { size: 'M', stock: 5, expectedStock: 5 },
          { size: 'G', stock: 9, expectedStock: 5 },
          { size: 'GG', stock: 2 },
        ],
      }).expect(200);

      const after = await adminProduct(shirtId);
      expect(after).toMatchObject({ stock: 16, reservedStock: 2 });
      expect(after.variants.map((variant) => variant.id)).toEqual(
        expect.arrayContaining(before.variants.map((variant) => variant.id)),
      );
    });

    it.each<[string, () => string, object]>([
      [
        'tamanho abaixo do reservado',
        () => shirtId,
        { removedVariants: [], variants: [{ size: 'M', stock: 1, expectedStock: 5 }] },
      ],
      [
        'remoção de tamanho reservado',
        () => shirtId,
        {
          removedVariants: [{ size: 'M', expectedStock: 5 }],
          variants: [{ size: 'G', stock: 5, expectedStock: 5 }],
        },
      ],
      ['remoção de todas as variações', () => shirtId, { variants: [] }],
      ['produto simples abaixo do reservado', () => bottleId, { stock: 1, expectedStock: 5 }],
    ])('recusa %s', async (_, id, body) => {
      await reserve(shirtId, 2, variantM);
      await reserve(bottleId, 2);
      const before = await quantities();

      await edit(id(), body).expect(400);

      expect(await quantities()).toEqual(before);
    });

    it('remover tamanho sem reserva zera a linha e mantém o vínculo', async () => {
      const orderId = await reserve(shirtId, 1, variantM);
      await pay(orderId);

      await edit(shirtId, {
        removedVariants: [{ size: 'M', expectedStock: 4 }],
        variants: [{ size: 'G', stock: 5, expectedStock: 5 }],
      }).expect(200);

      const item = await prisma.orderItem.findFirstOrThrow({ where: { orderId } });
      const kept = await prisma.productVariant.findUniqueOrThrow({ where: { id: variantM } });
      expect(item.variantId).toBe(variantM);
      expect(kept.stock).toBe(0);
      expect((await adminProduct(shirtId)).stock).toBe(5);
    });

    it('produto simples aceita novo estoque com a leitura atual', async () => {
      await reserve(bottleId, 2);

      await edit(bottleId, { stock: 12, expectedStock: 5 }).expect(200);

      expect(await adminProduct(bottleId)).toMatchObject({ stock: 12, reservedStock: 2 });
    });

    it.each(['com variações', 'simples'])(
      'edição simultânea ao checkout nunca deixa reservado acima do físico (%s)',
      async (kind) => {
        const outcomes = new Set<string>();

        for (let round = 0; round < 25; round += 1) {
          const variant = kind === 'simples' ? undefined : variantM;
          const id = variant ? shirtId : bottleId;
          await prisma.cartItem.deleteMany();
          await prisma.orderItem.deleteMany();
          await prisma.order.deleteMany();
          await prisma.productVariant.updateMany({ data: { stock: 5, reservedStock: 0 } });
          await prisma.product.update({
            where: { id },
            data: { stock: variant ? 10 : 5, reservedStock: 0 },
          });
          await addToCart(id, 3, variant);
          const chosen = await method('74000-000', 'pac');
          const change = variant
            ? {
                removedVariants: [],
                variants: [
                  { size: 'M', stock: 1, expectedStock: 5 },
                  { size: 'G', stock: 5, expectedStock: 5 },
                ],
              }
            : { stock: 1, expectedStock: 5 };

          const [order, admin] = await Promise.all([
            checkout(chosen).then((response) => response.status),
            new Promise((resolve) => setTimeout(resolve, round % 5)).then(() =>
              edit(id, change).then((response) => response.status),
            ),
          ]);
          outcomes.add(`${order}/${admin}`);

          const row = variant
            ? await prisma.productVariant.findUniqueOrThrow({ where: { id: variant } })
            : await prisma.product.findUniqueOrThrow({ where: { id } });
          expect(row.reservedStock).toBeLessThanOrEqual(row.stock);
          expect([row.stock, row.reservedStock]).toEqual(order === 201 ? [5, 3] : [1, 0]);
        }

        // Só há dois desfechos válidos: a venda vence ou a edição vence.
        for (const outcome of outcomes) expect(['201/400', '400/200']).toContain(outcome);
      },
      60_000,
    );

    it('pagamento simultâneo à edição de nome preserva a baixa', async () => {
      for (let round = 0; round < 10; round += 1) {
        const before = await prisma.product.findUniqueOrThrow({ where: { id: shirtId } });
        await prisma.productVariant.update({ where: { id: variantM }, data: { stock: 5 } });
        await prisma.product.update({ where: { id: shirtId }, data: { stock: 10 } });
        const orderId = await reserve(shirtId, 1, variantM);

        await Promise.all([pay(orderId), edit(shirtId, { name: `${before.name}` }).expect(200)]);

        expect(await adminProduct(shirtId)).toMatchObject({ stock: 9, reservedStock: 0 });
      }
    }, 60_000);
  });

  describe('escritas antigas e edições concorrentes', () => {
    const rows = (values: Array<[string, number, number?]>) =>
      values.map(([size, stock, expectedStock]) => ({ size, stock, expectedStock }));

    async function refused(id: string, body: object, status = 409) {
      const before = await quantities();
      const names = (await prisma.product.findMany({ orderBy: { id: 'asc' } })).map((p) => p.name);
      const response = await edit(id, { name: 'Não gravar', ...body }).expect(status);
      expect(await quantities()).toEqual(before);
      expect(
        (await prisma.product.findMany({ orderBy: { id: 'asc' } })).map((p) => p.name),
      ).toEqual(names);
      return response;
    }

    it.each<[string, () => string, object]>([
      ['novo estoque simples', () => bottleId, { stock: 9 }],
      ['novo total em produto com variações', () => shirtId, { stock: 99 }],
      [
        'quantidade de um tamanho',
        () => shirtId,
        {
          variants: rows([
            ['M', 9],
            ['G', 5],
          ]),
        },
      ],
      [
        'tamanho novo',
        () => shirtId,
        {
          variants: rows([
            ['M', 5],
            ['G', 5],
            ['GG', 1],
          ]),
        },
      ],
      ['remoção por omissão', () => shirtId, { variants: rows([['G', 5]]) }],
      ['conversão para variações', () => bottleId, { variants: rows([['M', 3]]) }],
      [
        'quantidade com leitura mas sem declarar remoções',
        () => shirtId,
        {
          variants: rows([
            ['M', 9, 5],
            ['G', 5, 5],
          ]),
        },
      ],
    ])('recusa requisição sem versão esperada: %s', async (_, id, body) => {
      const response = await refused(id(), body);
      expect(response.body.message).toMatch(/Abra o produto novamente|abra o produto novamente/);
    });

    it('painel antigo com reserva aberta não sobrescreve o físico', async () => {
      await reserve(shirtId, 2, variantM);
      await reserve(bottleId, 1);

      // O painel antigo envia o disponível como se fosse o físico.
      await refused(shirtId, {
        stock: 8,
        variants: rows([
          ['M', 3],
          ['G', 5],
        ]),
      });
      await refused(bottleId, { stock: 4 });
    });

    it('atualização só cadastral continua aceita, inclusive com o estoque igual', async () => {
      const before = await quantities();

      await edit(shirtId, {
        name: 'Camiseta 2',
        stock: 10,
        variants: rows([
          ['M', 5],
          ['G', 5],
        ]),
      }).expect(200);
      await edit(bottleId, { name: 'Garrafa 2', stock: 5 }).expect(200);

      expect(await quantities()).toEqual(before);
    });

    it('não zera tamanho cadastrado por outro administrador', async () => {
      // A abre o produto (M e G); B cadastra GG; A salva sem conhecer o GG.
      await edit(shirtId, {
        removedVariants: [],
        variants: rows([
          ['M', 5, 5],
          ['G', 5, 5],
          ['GG', 7],
        ]),
      }).expect(200);
      await edit(shirtId, {
        removedVariants: [],
        variants: rows([
          ['M', 6, 5],
          ['G', 5, 5],
        ]),
      }).expect(200);

      const after = await adminProduct(shirtId);
      expect(Object.fromEntries(after.variants.map((v) => [v.size, v.stock]))).toEqual({
        M: 6,
        G: 5,
        GG: 7,
      });
      expect(after.stock).toBe(18);
    });

    it('não sobrescreve nem remove tamanho alterado por outro administrador', async () => {
      await edit(shirtId, { removedVariants: [], variants: rows([['G', 2, 5]]) }).expect(200);

      await refused(shirtId, { removedVariants: [], variants: rows([['G', 8, 5]]) });
      await refused(shirtId, {
        removedVariants: [{ size: 'G', expectedStock: 5 }],
        variants: rows([['M', 5, 5]]),
      });
    });

    it('dois cadastros do mesmo tamanho: o segundo é recusado', async () => {
      await edit(shirtId, { removedVariants: [], variants: rows([['GG', 3]]) }).expect(200);
      await refused(shirtId, { removedVariants: [], variants: rows([['GG', 9]]) });
    });

    it('edições simultâneas do mesmo tamanho: exatamente uma vence', async () => {
      for (let round = 0; round < 15; round += 1) {
        await prisma.productVariant.update({ where: { id: variantM }, data: { stock: 5 } });
        const send = (stock: number) =>
          edit(shirtId, { removedVariants: [], variants: rows([['M', stock, 5]]) }).then(
            (response) => response.status,
          );

        const statuses = await Promise.all([send(7), send(9)]);

        expect([...statuses].sort()).toEqual([200, 409]);
        const row = await prisma.productVariant.findUniqueOrThrow({ where: { id: variantM } });
        expect(row.stock).toBe(statuses[0] === 200 ? 7 : 9);
      }
    }, 60_000);

    it('recusa converter em variações com leitura antiga do estoque', async () => {
      await edit(bottleId, { stock: 8, expectedStock: 5 }).expect(200);

      await refused(bottleId, {
        removedVariants: [],
        expectedStock: 5,
        variants: rows([['M', 5]]),
      });
    });

    it('segunda conversão com leitura de produto simples é recusada', async () => {
      const convert = (size: string) => ({
        removedVariants: [],
        expectedStock: 5,
        variants: rows([[size, 5]]),
      });
      await edit(bottleId, convert('M')).expect(200);

      await refused(bottleId, convert('G'));
      await refused(bottleId, convert('M'));
    });

    it('converte com a leitura atual', async () => {
      await edit(bottleId, {
        removedVariants: [],
        expectedStock: 5,
        variants: rows([
          ['M', 2],
          ['G', 3],
        ]),
      }).expect(200);

      expect(await adminProduct(bottleId)).toMatchObject({ stock: 5, reservedStock: 0 });
    });
  });

  describe('validação de quantidades', () => {
    const invalid: Array<[string, unknown]> = [
      ['fracionário', 1.5],
      ['negativo', -1],
      ['nulo', null],
      ['texto', '5'],
      ['booleano', true],
      ['objeto', {}],
      ['lista', [5]],
      ['acima do teto', 100_000_001],
    ];
    const bodies = (value: unknown): Array<[string, object]> => [
      ['stock', { stock: value }],
      ['expectedStock', { stock: 5, expectedStock: value }],
      ['variants.stock', { variants: [{ size: 'M', stock: value }] }],
      ['variants.expectedStock', { variants: [{ size: 'M', stock: 5, expectedStock: value }] }],
      ['removedVariants', { variants: [], removedVariants: [{ size: 'M', expectedStock: value }] }],
    ];

    it.each(invalid)('PATCH recusa valor %s com 400 e sem alterar o banco', async (_, value) => {
      for (const [, body] of bodies(value)) {
        const before = await quantities();
        await edit(shirtId, body).expect(400);
        await edit(bottleId, body).expect(400);
        expect(await quantities()).toEqual(before);
      }
    });

    it.each<[string, object]>([
      ['variants nulo', { variants: null }],
      ['variants objeto', { variants: { size: 'M', stock: 1 } }],
      ['variants texto', { variants: 'M' }],
      ['item nulo', { variants: [null] }],
      ['item número', { variants: [1] }],
      ['item lista', { variants: [[{ size: 'M', stock: 1 }]] }],
      ['item vazio', { variants: [{}] }],
      ['tamanho inexistente', { variants: [{ size: 'XG', stock: 1 }] }],
      ['campo extra', { variants: [{ size: 'M', stock: 1, reservedStock: 0 }] }],
      ['reservedStock no produto', { reservedStock: 0 }],
      ['removedVariants nulo', { removedVariants: null }],
      ['removedVariants sem versão', { variants: [], removedVariants: [{ size: 'M' }] }],
      [
        'tamanho repetido',
        {
          variants: [
            { size: 'M', stock: 1 },
            { size: 'M', stock: 2 },
          ],
        },
      ],
      [
        'alterado e removido',
        {
          variants: [{ size: 'M', stock: 1 }],
          removedVariants: [{ size: 'M', expectedStock: 5 }],
        },
      ],
      ['remoção sem variants', { removedVariants: [{ size: 'M', expectedStock: 5 }] }],
    ])('PATCH recusa %s', async (_, body) => {
      const before = await quantities();
      await edit(shirtId, body).expect(400);
      expect(await quantities()).toEqual(before);
    });

    it.each<[string, object]>([
      ['estoque fracionário', { stock: 1.5 }],
      ['estoque negativo', { stock: -1 }],
      ['estoque nulo', { stock: null }],
      ['variação fracionária', { variants: [{ size: 'M', stock: 0.5 }] }],
      ['variação negativa', { variants: [{ size: 'M', stock: -2 }] }],
      ['variants nulo', { variants: null }],
      ['item nulo', { variants: [null] }],
    ])('POST recusa %s sem criar produto', async (_, change) => {
      const count = await prisma.product.count();

      await request(server())
        .post('/admin/products')
        .set('Authorization', admin())
        .send({
          name: 'Novo',
          slug: 'novo',
          price: 10,
          image: '/uploads/products/a.jpg',
          stock: 1,
          categoryId,
          ...change,
        })
        .expect(400);

      expect(await prisma.product.count()).toBe(count);
    });
  });

  describe('P0-07 e P1-04 respostas administrativas', () => {
    function expectNoSecrets(value: unknown) {
      const text = JSON.stringify(value);
      expect(text).not.toMatch(/"(password|passwordHash|token|secret)"/i);
      expect(text).not.toContain('$2b$');
    }

    it('pedidos e clientes não expõem a senha e mantêm os dados comerciais', async () => {
      const orderId = await reserve(shirtId, 2, variantM);

      for (const path of [
        '/admin/orders',
        `/admin/orders/${orderId}`,
        '/admin/customers',
        `/admin/customers/${customerId}`,
      ]) {
        const response = await request(server())
          .get(path)
          .set('Authorization', admin())
          .expect(200);
        expectNoSecrets(response.body);
        expect(JSON.stringify(response.body)).toContain('ana@lab.test');
      }

      const order = await request(server())
        .get(`/admin/orders/${orderId}`)
        .set('Authorization', admin())
        .expect(200);
      expect(order.body.items[0]).toMatchObject({
        size: 'M',
        variantId: variantM,
        quantity: 2,
        price: 100.1,
      });
      expectNoSecrets((await checkoutReplay(orderId)).body);
    });

    async function checkoutReplay(orderId: string) {
      return request(server())
        .get(`/orders/order/${orderId}`)
        .set('Authorization', customer())
        .expect(200);
    }
  });
});
