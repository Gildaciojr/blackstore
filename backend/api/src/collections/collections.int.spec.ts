/**
 * Coleções com PostgreSQL real. Apaga tabelas: só roda no banco criado por
 * test/support/provision-disposable-db.sh, conferido antes de cada limpeza.
 */
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from '@jest/globals';
import * as jwt from 'jsonwebtoken';
import { Client } from 'pg';
import { Server } from 'http';
import request from 'supertest';

import { AdminModule } from '../admin/admin.module';
import { PrismaService } from '../prisma/prisma.service';
import { ProductsModule } from '../products/products.module';
import {
  assertDisposableConnection,
  readDisposableTarget,
  type DisposableTarget,
} from '../../test/support/disposable-database';
import { CollectionsModule } from './collections.module';

const suite = process.env.TEST_DATABASE_URL ? describe : describe.skip;

type CollectionBody = { id: string; version: number; productIds: string[] };
type PublicBody = { id: string; collections: string[] };

suite('Coleções comerciais com PostgreSQL real', () => {
  const saved = {
    DATABASE_URL: process.env.DATABASE_URL,
    JWT_SECRET: process.env.JWT_SECRET,
    ADMIN_JWT_SECRET: process.env.ADMIN_JWT_SECRET,
  };
  let app: INestApplication;
  let prisma: PrismaService;
  let target: DisposableTarget;
  let ids: string[];
  let hiddenId: string;

  const PANTS = 'conjunto-de-calcas';
  const SHORTS = 'conjunto-de-shorts';
  const JUMPSUIT = 'macacao';

  const server = () => app.getHttpServer() as Server;
  const token = () => `Bearer ${jwt.sign({ role: 'admin' }, 'int-admin-secret')}`;
  const put = (path: string, body: object) =>
    request(server()).put(path).set('Authorization', token()).send(body);
  const setProducts = (id: string, version: number, productIds: string[]) =>
    put(`/admin/collections/${id}/products`, { version, productIds });
  const setMembership = (id: string, expectedCollectionIds: string[], collectionIds: string[]) =>
    put(`/admin/products/${id}/collections`, { expectedCollectionIds, collectionIds });
  const read = async (id: string) => {
    const response = await request(server())
      .get('/admin/collections')
      .set('Authorization', token())
      .expect(200);
    const found = (response.body as CollectionBody[]).find((item) => item.id === id);
    if (!found) throw new Error(`Coleção ausente: ${id}`);
    return found;
  };
  const catalog = async () =>
    (await request(server()).get('/products').expect(200)).body as PublicBody[];
  /** Tudo o que uma associação não pode mudar. */
  const snapshot = () =>
    prisma.product.findMany({
      include: { variants: { orderBy: { id: 'asc' } }, medias: true },
      orderBy: { id: 'asc' },
    });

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
      imports: [AdminModule, ProductsModule, CollectionsModule],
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
    await assertDisposableConnection(
      (sql) => prisma.$queryRawUnsafe<Record<string, unknown>[]>(sql),
      target,
    );
    await prisma.$executeRawUnsafe('TRUNCATE "Product","Category","AdminAuditLog" CASCADE');
    await prisma.collection.updateMany({ data: { version: 0 } });
    const category = await prisma.category.create({ data: { name: 'Teste', slug: 'teste' } });
    ids = [];
    for (let index = 0; index < 5; index += 1) {
      const product = await prisma.product.create({
        data: {
          name: `Peça ${index}`,
          slug: `peca-${index}`,
          description: 'Descrição',
          price: 100 + index,
          oldPrice: 150,
          image: '/uploads/products/a.jpg',
          stock: 7,
          reservedStock: 2,
          wholesaleEnabled: index % 2 === 0,
          active: index !== 4,
          categoryId: category.id,
          medias: { create: [{ type: 'image', url: '/uploads/products/a.jpg' }] },
          variants: { create: [{ size: 'M', stock: 7, reservedStock: 2, priceCents: 9990 }] },
        },
      });
      ids.push(product.id);
    }
    hiddenId = ids[4];
  });

  it('a migration cria as três coleções, na ordem', async () => {
    const response = await request(server())
      .get('/admin/collections')
      .set('Authorization', token())
      .expect(200);
    expect(response.body).toEqual([
      { id: PANTS, slug: PANTS, name: 'Conjunto de calças', version: 0, productIds: [] },
      { id: SHORTS, slug: SHORTS, name: 'Conjunto de shorts', version: 0, productIds: [] },
      { id: JUMPSUIT, slug: JUMPSUIT, name: 'Macacão', version: 0, productIds: [] },
    ]);
  });

  it('recusa quem não é administrador, inclusive o token de cliente', async () => {
    const customer = `Bearer ${jwt.sign({ userId: 'x' }, 'int-customer-secret')}`;
    const forged = `Bearer ${jwt.sign({ role: 'admin' }, 'outro-segredo')}`;
    for (const authorization of ['', customer, forged]) {
      await request(server())
        .get('/admin/collections')
        .set('Authorization', authorization)
        .expect(401);
      await request(server())
        .put(`/admin/collections/${PANTS}/products`)
        .set('Authorization', authorization)
        .send({ version: 0, productIds: [ids[0]] })
        .expect(401);
      await request(server())
        .put(`/admin/products/${ids[0]}/collections`)
        .set('Authorization', authorization)
        .send({ collectionIds: [PANTS], expectedCollectionIds: [] })
        .expect(401);
    }
    expect(await prisma.collectionProduct.count()).toBe(0);
  });

  it('inclui e retira em uma única gravação, sem tocar nos produtos', async () => {
    const before = await snapshot();
    const first = await setProducts(PANTS, 0, [ids[0], ids[1]]).expect(200);
    expect((first.body as CollectionBody).version).toBe(1);
    await setProducts(PANTS, 1, [ids[1], ids[2]]).expect(200);

    const stored = await read(PANTS);
    expect([...stored.productIds].sort()).toEqual([ids[1], ids[2]].sort());
    expect(await snapshot()).toEqual(before);

    // Esvaziar não exclui nem esconde nada do catálogo geral.
    await setProducts(PANTS, 2, []).expect(200);
    expect(await snapshot()).toEqual(before);
    expect(await catalog()).toHaveLength(4);
    const log = await prisma.adminAuditLog.findMany({ orderBy: { createdAt: 'asc' } });
    expect(log.map(({ details }) => details)).toEqual(['+2 -0', '+1 -1', '+0 -2']);
  });

  it('publica só o endereço das coleções, sem duplicar e sem produto inativo', async () => {
    await setProducts(PANTS, 0, [ids[0], hiddenId]).expect(200);
    await setProducts(JUMPSUIT, 0, [ids[0], ids[1]]).expect(200);

    const products = await catalog();
    expect(products).toHaveLength(4);
    expect(products.some(({ id }) => id === hiddenId)).toBe(false);
    const of = (id: string) => products.find((item) => item.id === id)?.collections;
    expect([...(of(ids[0]) ?? [])].sort()).toEqual([PANTS, JUMPSUIT]);
    expect(of(ids[1])).toEqual([JUMPSUIT]);
    expect(of(ids[2])).toEqual([]);
    // O painel continua vendo o inativo associado.
    expect((await read(PANTS)).productIds).toContain(hiddenId);
  });

  it('recusa identificadores inválidos e não grava parte da seleção', async () => {
    await setProducts(PANTS, 0, [ids[0], 'nao-existe']).expect(400);
    await setProducts(PANTS, 0, [ids[0], ids[0]]).expect(400);
    await setProducts('outra', 0, [ids[0]]).expect(404);
    await put(`/admin/collections/${PANTS}/products`, { productIds: [ids[0]] }).expect(400);
    await put(`/admin/collections/${PANTS}/products`, {
      version: 0,
      productIds: [ids[0]],
      price: 1,
    }).expect(400);
    await setMembership(ids[0], [], ['outra']).expect(400);
    await setMembership('nao-existe', [], [PANTS]).expect(404);
    expect(await prisma.collectionProduct.count()).toBe(0);
    expect((await read(PANTS)).version).toBe(0);
  });

  it('não sobrescreve uma seleção mais nova, e repetir o envio não é conflito', async () => {
    await setProducts(PANTS, 0, [ids[0]]).expect(200);
    await setProducts(PANTS, 0, [ids[1]]).expect(409);
    expect((await read(PANTS)).productIds).toEqual([ids[0]]);

    await setProducts(PANTS, 0, [ids[0]]).expect(200);
    expect((await read(PANTS)).version).toBe(1);
  });

  it('entre gravações simultâneas, só uma entra', async () => {
    const results = await Promise.all(
      [0, 1, 2, 3].map((index) => setProducts(PANTS, 0, [ids[index]])),
    );
    expect(results.map(({ status }) => status).sort()).toEqual([200, 409, 409, 409]);
    const winner = results.findIndex(({ status }) => status === 200);
    expect(await read(PANTS)).toMatchObject({ version: 1, productIds: [ids[winner]] });
  });

  it('a edição do produto e a central enxergam a mesma associação', async () => {
    const before = await snapshot();
    await setMembership(ids[0], [], [PANTS, SHORTS]).expect(200);
    expect((await read(PANTS)).productIds).toEqual([ids[0]]);
    expect((await read(PANTS)).version).toBe(1);

    // Central aberta antes da edição do produto.
    await setProducts(PANTS, 0, [ids[1]]).expect(409);
    // Produto aberto antes de a central mudar.
    await setProducts(SHORTS, 1, []).expect(200);
    await setMembership(ids[0], [PANTS, SHORTS], [JUMPSUIT]).expect(409);

    await setMembership(ids[0], [PANTS], [JUMPSUIT]).expect(200);
    expect((await read(PANTS)).productIds).toEqual([]);
    expect((await read(JUMPSUIT)).productIds).toEqual([ids[0]]);
    // Coleções que não mudaram mantêm a versão.
    expect((await read(SHORTS)).version).toBe(2);
    expect(await snapshot()).toEqual(before);
  });

  it('as duas telas ao mesmo tempo nunca perdem uma gravação em silêncio', async () => {
    for (let round = 0; round < 10; round += 1) {
      const { version, productIds } = await read(PANTS);
      const wanted = productIds.length > 0 ? [] : [ids[1]];
      const member = productIds.includes(ids[0]);
      const [central, form] = await Promise.all([
        setProducts(PANTS, version, wanted),
        setMembership(ids[0], member ? [PANTS] : [], member ? [] : [PANTS]),
      ]);
      expect([200, 409]).toContain(central.status);
      expect([200, 409]).toContain(form.status);
      const after = (await read(PANTS)).productIds;
      if (form.status === 200 && central.status === 409) {
        expect(after.includes(ids[0])).toBe(!member);
      }
      if (central.status === 200 && form.status === 409) expect(after).toEqual(wanted);
    }
  });

  it('excluir o produto remove só a associação', async () => {
    await setProducts(PANTS, 0, [ids[0], ids[1]]).expect(200);
    await prisma.product.update({ where: { id: ids[0] }, data: { reservedStock: 0 } });
    await prisma.productVariant.updateMany({
      where: { productId: ids[0] },
      data: { reservedStock: 0 },
    });
    await request(server())
      .delete(`/admin/products/${ids[0]}`)
      .set('Authorization', token())
      .expect(200);
    expect((await read(PANTS)).productIds).toEqual([ids[1]]);
    expect(await prisma.collection.count()).toBe(3);
  });
});
