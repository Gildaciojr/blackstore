/**
 * Comunidade com PostgreSQL real. Apaga tabelas: só roda no banco criado por
 * test/support/provision-disposable-db.sh, conferido antes de cada limpeza.
 */
import { randomUUID } from 'crypto';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from '@jest/globals';
import helmet from 'helmet';
import * as jwt from 'jsonwebtoken';
import { Client } from 'pg';
import { Server } from 'http';
import sharp from 'sharp';
import request from 'supertest';

import { PrismaService } from '../prisma/prisma.service';
import { RateLimiter } from '../security/rate-limiter';
import {
  assertDisposableConnection,
  readDisposableTarget,
  type DisposableTarget,
} from '../../test/support/disposable-database';
import { CommunityAdminService } from './community-admin.service';
import { CommunityModule } from './community.module';
import { ADMIN_CONSENT, CONSENT, MAX_PHOTO_BYTES, MAX_STORED_PHOTOS } from './community.rules';

const suite = process.env.TEST_DATABASE_URL ? describe : describe.skip;

type Mine = {
  enabled: boolean;
  items: { id: string; state: string }[];
  photos: PhotoBody[];
  itemsNext: string | null;
  photosNext: string | null;
};
type PhotoBody = {
  id: string;
  status: string;
  hasImage: boolean;
  revoked: boolean;
  publicName: string | null;
  rejectionReason: string | null;
};
type GalleryBody = {
  enabled: boolean;
  photos: {
    id: string;
    author: string | null;
    instagram: string | null;
    verified: boolean;
    product: { name: string; slug: string | null } | null;
  }[];
};
type Listing = { total: number; items: { id: string; featured: boolean; verified: boolean }[] };

suite('Comunidade com PostgreSQL real', () => {
  const saved = {
    DATABASE_URL: process.env.DATABASE_URL,
    JWT_SECRET: process.env.JWT_SECRET,
    ADMIN_JWT_SECRET: process.env.ADMIN_JWT_SECRET,
  };
  let app: INestApplication;
  let prisma: PrismaService;
  let target: DisposableTarget;
  let jpeg: Buffer;
  let ana: string;
  let bia: string;
  let productId: string;

  const server = () => app.getHttpServer() as Server;
  const customerToken = (id: string) =>
    `Bearer ${jwt.sign({ userId: id, v: 0 }, 'int-customer-secret')}`;
  const adminToken = () => `Bearer ${jwt.sign({ role: 'admin' }, 'int-admin-secret')}`;

  /** Pedido com um item por tamanho pedido; devolve os itens. */
  const order = async (
    customerId: string,
    { status = 'delivered', payment = 'paid', items = 1 } = {},
  ) => {
    const created = await prisma.order.create({
      data: {
        customerId,
        status,
        subtotal: 100,
        total: 100,
        payment: { create: { method: 'pix', status: payment, amount: 100 } },
        items: {
          create: Array.from({ length: items }, () => ({ productId, quantity: 1, price: 100 })),
        },
      },
      include: { items: true },
    });
    return created.items.map(({ id }) => id);
  };

  const send = (
    customerId: string,
    itemId: string,
    {
      key = randomUUID() as string,
      file = jpeg,
      name = 'look.jpg',
      type = 'image/jpeg',
      ...fields
    }: {
      key?: string;
      file?: Buffer;
      name?: string;
      type?: string;
      consent?: string;
      consentVersion?: string;
      showName?: string;
    } = {},
  ) =>
    request(server())
      .post(`/community/items/${itemId}/photo`)
      .set('Authorization', customerToken(customerId))
      .field('submissionKey', key)
      .field('consent', fields.consent ?? 'true')
      .field('consentVersion', fields.consentVersion ?? CONSENT.version)
      .field('showName', fields.showName ?? 'true')
      .attach('file', file, { filename: name, contentType: type });

  const submitted = async (customerId = ana) => {
    const [item] = await order(customerId);
    const response = await send(customerId, item).expect(201);
    return response.body as PhotoBody;
  };
  const moderate = (id: string, body: object) =>
    request(server())
      .post(`/admin/community/photos/${id}/moderation`)
      .set('Authorization', adminToken())
      .send(body);
  const published = async (customerId = ana) => {
    const photo = await submitted(customerId);
    await moderate(photo.id, { action: 'approve' }).expect(201);
    return photo;
  };
  const gallery = async () =>
    (await request(server()).get('/community?v=2').expect(200)).body as GalleryBody;
  const mine = async (customerId: string) =>
    (
      await request(server())
        .get('/community/mine')
        .set('Authorization', customerToken(customerId))
        .expect(200)
    ).body as Mine;
  const listing = async (status: string) =>
    (
      await request(server())
        .get(`/admin/community/photos?status=${status}`)
        .set('Authorization', adminToken())
        .expect(200)
    ).body as Listing;
  const publicStatus = async (id: string, variant = 'medium') =>
    (await request(server()).get(`/community/photos/${id}/${variant}`)).status;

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

    const moduleRef = await Test.createTestingModule({ imports: [CommunityModule] }).compile();
    app = moduleRef.createNestApplication();
    // Como em main.ts: o padrão dele, same-origin, impediria a loja de exibir as fotos.
    app.use(helmet());
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    // Porta fixa: os testes simultâneos dividem o mesmo servidor.
    await app.listen(0, '127.0.0.1');
    prisma = app.get(PrismaService, { strict: false });
    jpeg = await sharp({
      create: { width: 900, height: 1200, channels: 3, background: '#7a5c3a' },
    })
      .withExif({ IFD3: { GPSLatitudeRef: 'S', GPSLatitude: '16/1 40/1 0/1' } })
      .jpeg()
      .toBuffer();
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
    await prisma.$executeRawUnsafe(
      'TRUNCATE "Customer","Product","Category","AdminAuditLog" CASCADE',
    );
    await prisma.communitySettings.updateMany({ data: { enabled: true } });
    // A contagem de tentativas fica em memória e passaria de um teste para o outro.
    const limiter = app.get(RateLimiter, { strict: false });
    (limiter as unknown as { windows: Map<string, unknown> }).windows.clear();

    const customer = (name: string) =>
      prisma.customer.create({
        data: { name, surname: 'Sobrenome', email: `${name}@lab.test`, password: 'x' },
      });
    ana = (await customer('Ana')).id;
    bia = (await customer('Bia')).id;
    const category = await prisma.category.create({ data: { name: 'Teste', slug: 'teste' } });
    productId = (
      await prisma.product.create({
        data: {
          name: 'Conjunto',
          slug: 'conjunto',
          price: 100,
          image: '/uploads/products/a.jpg',
          stock: 5,
          categoryId: category.id,
        },
      })
    ).id;
  });

  describe('envio', () => {
    it('grava pendente, com autorização registrada e sem nada público', async () => {
      const [item] = await order(ana);
      const { body } = await send(ana, item).expect(201);
      const photo = body as PhotoBody;
      expect(photo).toMatchObject({ status: 'PENDING', hasImage: true, publicName: 'Ana' });

      const row = await prisma.communityPhoto.findUniqueOrThrow({
        where: { id: photo.id },
        include: { files: true, orderItem: true },
      });
      expect(row).toMatchObject({
        customerId: ana,
        orderItemId: item,
        consentVersion: CONSENT.version,
        consentRevokedAt: null,
        publishedAt: null,
      });
      expect(Date.now() - (row.consentAt?.getTime() ?? 0)).toBeLessThan(10_000);
      expect(row.files.map(({ variant }) => variant).sort()).toEqual(['large', 'medium', 'small']);
      for (const { bytes } of row.files) {
        const metadata = await sharp(Buffer.from(bytes)).metadata();
        expect([metadata.format, metadata.exif]).toEqual(['webp', undefined]);
      }
      expect((await gallery()).photos).toEqual([]);
      expect(await publicStatus(photo.id)).toBe(404);
    });

    it.each([
      ['pendente de pagamento', { status: 'pending', payment: 'pending' }],
      ['pago e ainda não enviado', { status: 'paid', payment: 'paid' }],
      ['enviado e não entregue', { status: 'shipped', payment: 'paid' }],
      ['entregue com pagamento recusado', { status: 'delivered', payment: 'failed' }],
      ['cancelado', { status: 'canceled', payment: 'paid' }],
    ])('recusa pedido %s', async (_name, state) => {
      const [item] = await order(ana, state);
      await send(ana, item).expect(403);
      expect((await mine(ana)).items).toEqual([]);
      expect(await prisma.communityPhoto.count()).toBe(0);
    });

    it('responde igual para item de outra pessoa e item inexistente', async () => {
      const [foreign] = await order(bia);
      const other = await send(ana, foreign).expect(403);
      const unknown = await send(ana, randomUUID()).expect(403);
      expect(other.body).toEqual(unknown.body);
      // O código do pedido não vale como item, nem para a dona.
      const { orderId } = await prisma.orderItem.findUniqueOrThrow({ where: { id: foreign } });
      await send(bia, orderId).expect(403);
      expect(await prisma.communityPhoto.count()).toBe(0);
    });

    it('exige sessão de cliente', async () => {
      const [item] = await order(ana);
      const path = `/community/items/${item}/photo`;
      await request(server()).post(path).expect(401);
      await request(server()).post(path).set('Authorization', adminToken()).expect(401);
      await request(server()).get('/community/mine').expect(401);
    });

    it('exige autorização explícita e o texto vigente', async () => {
      const [item] = await order(ana);
      await send(ana, item, { consent: 'false' }).expect(400);
      await send(ana, item, { consent: '' }).expect(400);
      await send(ana, item, { consentVersion: '2020-01-01' }).expect(409);
      expect(await prisma.communityPhoto.count()).toBe(0);
    });

    it('recusa arquivos disfarçados, corrompidos e grandes demais', async () => {
      const [item] = await order(ana);
      const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>');
      await send(ana, item, { file: svg, name: 'foto.jpg' }).expect(415);
      await send(ana, item, { file: svg, name: 'a.svg', type: 'image/svg+xml' }).expect(415);
      await send(ana, item, { file: Buffer.from('MZ\u0090executável') }).expect(415);
      await send(ana, item, { file: jpeg.subarray(0, 900) }).expect(400);
      await send(ana, item, { file: Buffer.alloc(0) }).expect(400);
      const heavy = Buffer.concat([jpeg, Buffer.alloc(MAX_PHOTO_BYTES)]);
      await send(ana, item, { file: heavy }).expect(413);
      await request(server())
        .post(`/community/items/${item}/photo`)
        .set('Authorization', customerToken(ana))
        .field('submissionKey', randomUUID())
        .field('consent', 'true')
        .field('consentVersion', CONSENT.version)
        .field('showName', 'false')
        .expect(400);
      expect(await prisma.communityPhoto.count()).toBe(0);
    });

    it('repetir o mesmo envio devolve a mesma foto', async () => {
      const [item, other] = await order(ana, { items: 2 });
      const key = randomUUID();
      const first = await send(ana, item, { key }).expect(201);
      const again = await send(ana, item, { key }).expect(201);
      expect((again.body as PhotoBody).id).toBe((first.body as PhotoBody).id);
      await send(ana, other, { key }).expect(409);
      expect(await prisma.communityPhoto.count()).toBe(1);
    });

    it('envios simultâneos do mesmo item gravam uma única foto', async () => {
      const [item] = await order(ana);
      const results = await Promise.all(Array.from({ length: 5 }, () => send(ana, item)));
      expect(results.map(({ status }) => status).sort()).toEqual([201, 409, 409, 409, 409]);
      expect(await prisma.communityPhoto.count()).toBe(1);

      const [second] = await order(ana);
      const key = randomUUID();
      const same = await Promise.all(Array.from({ length: 4 }, () => send(ana, second, { key })));
      expect(new Set(same.map(({ body }) => (body as PhotoBody).id)).size).toBe(1);
    });

    it('o próprio banco recusa duas fotos ativas e publicação sem autorização', async () => {
      const photo = await submitted();
      const row = await prisma.communityPhoto.findUniqueOrThrow({ where: { id: photo.id } });
      await expect(
        prisma.communityPhoto.create({
          data: { ...row, id: randomUUID(), submissionKey: randomUUID() },
        }),
      ).rejects.toThrow();
      for (const data of [
        { status: 'APPROVED' as const },
        { status: 'APPROVED' as const, publishedAt: new Date(), consentRevokedAt: new Date() },
        { status: 'REJECTED' as const },
        { activeItemId: null },
      ]) {
        await expect(
          prisma.communityPhoto.update({ where: { id: photo.id }, data }),
        ).rejects.toThrow();
      }
    });

    it('permite reenviar depois da recusa, até o limite do item', async () => {
      const [item] = await order(ana);
      for (let round = 0; round < 5; round += 1) {
        const { body } = await send(ana, item).expect(201);
        await moderate((body as PhotoBody).id, { action: 'reject', reason: 'quality' }).expect(201);
      }
      await send(ana, item).expect(400);
      expect((await mine(ana)).items[0].state).toBe('limit');
    });

    it('limita envios por dia e tentativas por hora', async () => {
      const items = await order(ana, { items: 11 });
      for (const item of items.slice(0, 10)) await send(ana, item).expect(201);
      const refused = await send(ana, items[10]).expect(400);
      expect(JSON.stringify(refused.body)).toContain('limite de fotos de hoje');
      // Tentativas inválidas também contam.
      for (let attempt = 0; attempt < 9; attempt += 1) await send(ana, randomUUID()).expect(403);
      await send(ana, items[10]).expect(429);
      const [other] = await order(bia);
      await send(bia, other).expect(201);
    });
  });

  describe('acesso às fotos', () => {
    it('pendente só abre para a dona e para o painel', async () => {
      const { id } = await submitted();
      expect(await publicStatus(id)).toBe(404);
      const path = `/community/mine/${id}/small`;
      await request(server()).get(path).expect(401);
      await request(server()).get(path).set('Authorization', customerToken(bia)).expect(404);
      const own = await request(server())
        .get(path)
        .set('Authorization', customerToken(ana))
        .expect(200);
      expect(own.headers['cache-control']).toBe('private, no-store');
      expect(own.headers['content-type']).toBe('image/webp');

      const internal = `/admin/community/photos/${id}/large`;
      await request(server()).get(internal).expect(401);
      await request(server()).get(internal).set('Authorization', customerToken(ana)).expect(401);
      await request(server()).get(internal).set('Authorization', adminToken()).expect(200);
    });

    it('rotas administrativas recusam visitante, cliente e token falso', async () => {
      const { id } = await submitted();
      const forged = `Bearer ${jwt.sign({ role: 'admin' }, 'outro-segredo')}`;
      for (const authorization of ['', customerToken(ana), forged]) {
        const call = (method: 'get' | 'post' | 'patch' | 'put', path: string, body?: object) =>
          request(server())
            [method](`/admin/community${path}`)
            .set('Authorization', authorization)
            .send(body)
            .expect(401);
        await call('get', '/summary');
        await call('get', '/photos?status=PENDING');
        await call('post', `/photos/${id}/moderation`, { action: 'approve' });
        await call('patch', `/photos/${id}/featured`, { featured: true });
        await call('post', `/photos/${id}/move`, { direction: 'first' });
        await call('put', '/settings', { enabled: false });
      }
      expect((await listing('PENDING')).total).toBe(1);
    });

    it('a galeria não expõe nenhum dado pessoal nem identificador da compra', async () => {
      const { id } = await published();
      const [item] = await prisma.orderItem.findMany({ include: { order: true } });
      const response = await request(server()).get('/community?v=2').expect(200);
      expect(response.headers['cache-control']).toBe('no-store');
      expect(response.body).toEqual({
        enabled: true,
        photos: [
          {
            id,
            width: 900,
            height: 1200,
            featured: false,
            author: 'Ana',
            instagram: null,
            verified: true,
            product: { name: 'Conjunto', slug: 'conjunto' },
          },
        ],
      });
      for (const secret of [ana, item.id, item.orderId, productId, 'Sobrenome', '@lab.test']) {
        expect(response.text).not.toContain(secret);
      }
    });

    it('anônima quando a cliente não autoriza o nome', async () => {
      const [item] = await order(ana);
      const { body } = await send(ana, item, { showName: 'false' }).expect(201);
      await moderate((body as PhotoBody).id, { action: 'approve' }).expect(201);
      expect((await gallery()).photos[0].author).toBeNull();
    });

    it('produto inativo ou esgotado mantém o nome, sem endereço', async () => {
      await published();
      await prisma.product.update({ where: { id: productId }, data: { active: false } });
      expect((await gallery()).photos[0].product).toEqual({ name: 'Conjunto', slug: null });
      await prisma.product.update({ where: { id: productId }, data: { active: true, stock: 0 } });
      expect((await gallery()).photos[0].product?.slug).toBeNull();
    });

    it('a foto pública exige nova conferência a cada uso e responde 304 sem reenviar', async () => {
      const { id } = await published();
      const path = `/community/photos/${id}/medium`;
      const first = await request(server()).get(path).expect(200);
      expect(first.headers['cache-control']).toBe('private, no-cache');
      expect(first.headers['cross-origin-resource-policy']).toBe('same-site');
      const etag = first.headers.etag;
      // A confirmação substitui os cabeçalhos da cópia guardada: precisa manter a permissão.
      const again = await request(server()).get(path).set('If-None-Match', etag).expect(304);
      expect(again.headers['cross-origin-resource-policy']).toBe('same-site');
      expect(again.headers['cache-control']).toBe('private, no-cache');
      await request(server()).get(`/community/photos/${id}/original`).expect(404);
      await request(server()).get(`/community/photos/${id}/__proto__`).expect(404);

      await request(server())
        .delete(`/community/mine/${id}`)
        .set('Authorization', customerToken(ana))
        .expect(200);
      // Nem quem já tinha a foto guardada recebe confirmação para reutilizá-la.
      await request(server()).get(path).set('If-None-Match', etag).expect(404);
    });

    it('sai da loja se o pedido deixar de estar pago e entregue', async () => {
      const { id } = await published();
      await prisma.order.updateMany({ data: { status: 'shipped' } });
      expect((await gallery()).photos).toEqual([]);
      expect(await publicStatus(id)).toBe(404);
      expect((await listing('APPROVED')).items[0].verified).toBe(false);
    });
  });

  describe('retirada pela cliente', () => {
    it('apaga os arquivos, revoga a autorização e libera novo envio', async () => {
      const { id } = await published();
      const withdraw = (customerId: string) =>
        request(server())
          .delete(`/community/mine/${id}`)
          .set('Authorization', customerToken(customerId));
      await withdraw(bia).expect(404);
      expect(await publicStatus(id)).toBe(200);

      await withdraw(ana).expect(200);
      expect((await gallery()).photos).toEqual([]);
      for (const variant of ['small', 'medium', 'large']) {
        expect(await publicStatus(id, variant)).toBe(404);
      }
      expect(await prisma.communityPhotoFile.count()).toBe(0);
      const row = await prisma.communityPhoto.findUniqueOrThrow({ where: { id } });
      expect(row).toMatchObject({ status: 'REMOVED', removedBy: 'customer', activeItemId: null });
      expect(row.consentRevokedAt).not.toBeNull();
      // Repetir não muda nada, e o painel não consegue publicar de novo.
      await withdraw(ana).expect(200);
      await moderate(id, { action: 'approve' }).expect(409);
      await send(ana, row.orderItemId ?? '').expect(201);
    });

    it('apaga também uma foto recusada, sem mudar a situação', async () => {
      const { id } = await submitted();
      await moderate(id, { action: 'reject', reason: 'other', note: 'Motivo' }).expect(201);
      const { body } = await request(server())
        .delete(`/community/mine/${id}`)
        .set('Authorization', customerToken(ana))
        .expect(200);
      expect(body).toMatchObject({ status: 'REJECTED', revoked: true, hasImage: false });
    });

    it('retirada e aprovação simultâneas nunca deixam a foto pública', async () => {
      for (let round = 0; round < 8; round += 1) {
        const { id } = await submitted();
        const [approval, withdrawal] = await Promise.all([
          moderate(id, { action: 'approve' }),
          request(server())
            .delete(`/community/mine/${id}`)
            .set('Authorization', customerToken(ana)),
        ]);
        expect([201, 409]).toContain(approval.status);
        expect(withdrawal.status).toBe(200);
        expect(await publicStatus(id)).toBe(404);
      }
    });
  });

  describe('moderação', () => {
    it('aprova uma vez, mesmo com cliques repetidos ao mesmo tempo', async () => {
      const { id } = await submitted();
      const results = await Promise.all(
        Array.from({ length: 5 }, () => moderate(id, { action: 'approve' })),
      );
      expect(results.every(({ status }) => status === 201)).toBe(true);
      expect(await prisma.adminAuditLog.count({ where: { targetId: id } })).toBe(1);
      expect((await gallery()).photos).toHaveLength(1);
    });

    it('decisões opostas ao mesmo tempo: uma vale, a outra é recusada', async () => {
      for (let round = 0; round < 6; round += 1) {
        const { id } = await submitted();
        const results = await Promise.all([
          moderate(id, { action: 'approve' }),
          moderate(id, { action: 'reject', reason: 'quality' }),
        ]);
        expect(results.map(({ status }) => status).sort()).toEqual([201, 409]);
        expect(await prisma.adminAuditLog.count({ where: { targetId: id } })).toBe(1);
      }
    });

    it('a recusa exige motivo, avisa a cliente e fica no registro', async () => {
      const { id } = await submitted();
      await moderate(id, { action: 'reject' }).expect(400);
      await moderate(id, { action: 'reject', reason: 'inventado' }).expect(400);
      await moderate(id, { action: 'publicar' }).expect(400);
      await moderate(id, { action: 'reject', reason: 'quality', note: 'Tente com luz.' }).expect(
        201,
      );
      expect((await mine(ana)).photos[0]).toMatchObject({
        status: 'REJECTED',
        rejectionReason: 'quality',
      });
      expect((await mine(ana)).items[0].state).toBe('available');
      const [entry] = await prisma.adminAuditLog.findMany();
      expect(entry).toMatchObject({
        action: 'community-rejected',
        targetId: id,
        details: 'quality: Tente com luz.',
      });
    });

    it('retirada pela loja revoga o acesso público e mantém o arquivo só para conferência', async () => {
      const { id } = await published();
      await moderate(id, { action: 'remove', note: 'Pedido da equipe' }).expect(201);
      expect(await publicStatus(id)).toBe(404);
      expect((await gallery()).photos).toEqual([]);
      await request(server())
        .get(`/admin/community/photos/${id}/small`)
        .set('Authorization', adminToken())
        .expect(200);
    });

    it('não publica foto de pedido que deixou de valer', async () => {
      const { id } = await submitted();
      await prisma.payment.updateMany({ data: { status: 'failed' } });
      await moderate(id, { action: 'approve' }).expect(409);
      expect(await publicStatus(id)).toBe(404);
    });

    it('ordena, destaca e mantém a ordem com mudanças simultâneas', async () => {
      const ids: string[] = [];
      for (let index = 0; index < 4; index += 1) ids.unshift((await published()).id);
      const shown = async () => (await gallery()).photos.map(({ id }) => id);
      const move = (id: string, direction: string) =>
        request(server())
          .post(`/admin/community/photos/${id}/move`)
          .set('Authorization', adminToken())
          .send({ direction })
          .expect(201);
      const [a, b, c, d] = ids;
      expect(await shown()).toEqual([a, b, c, d]);
      await move(c, 'up');
      expect(await shown()).toEqual([a, c, b, d]);
      await move(a, 'down');
      expect(await shown()).toEqual([c, a, b, d]);
      await move(d, 'first');
      expect(await shown()).toEqual([d, c, a, b]);
      expect((await move(d, 'up')).body).toEqual({ moved: false });

      await request(server())
        .patch(`/admin/community/photos/${b}/featured`)
        .set('Authorization', adminToken())
        .send({ featured: true })
        .expect(200);
      expect(await shown()).toEqual([b, d, c, a]);

      await Promise.all(
        [a, c, d, a, c, d].map((id, index) => move(id, index % 2 ? 'first' : 'up')),
      );
      const positions = await prisma.communityPhoto.findMany({ select: { position: true } });
      expect(new Set(positions.map(({ position }) => position)).size).toBe(4);
      expect((await shown()).sort()).toEqual([...ids].sort());
    });

    it('desligar a seção esconde tudo e pausa envios; religar devolve', async () => {
      const { id } = await published();
      const toggle = (enabled: boolean) =>
        request(server())
          .put('/admin/community/settings')
          .set('Authorization', adminToken())
          .send({ enabled })
          .expect(200);
      await toggle(false);
      expect(await gallery()).toEqual({ enabled: false, photos: [] });
      expect(await publicStatus(id)).toBe(404);
      const [item] = await order(bia);
      await send(bia, item).expect(503);
      await toggle(true);
      expect((await gallery()).photos).toHaveLength(1);
      expect(await publicStatus(id)).toBe(200);
      expect(
        (await prisma.adminAuditLog.findMany({ where: { targetId: 'community' } })).length,
      ).toBe(2);
    });

    it('resume contagens e espaço, e apaga arquivos encerrados depois do prazo', async () => {
      const kept = await published();
      const rejected = await submitted(bia);
      await moderate(rejected.id, { action: 'reject', reason: 'quality' }).expect(201);
      const { body } = await request(server())
        .get('/admin/community/summary')
        .set('Authorization', adminToken())
        .expect(200);
      expect(body).toMatchObject({
        enabled: true,
        counts: { PENDING: 0, APPROVED: 1, REJECTED: 1, REMOVED: 0 },
        oldestPendingAt: null,
        storage: { photos: 2 },
      });
      expect((body as { storage: { bytes: number } }).storage.bytes).toBeGreaterThan(1000);

      const admin = app.get(CommunityAdminService);
      expect(await admin.discardClosedFiles()).toBe(0);
      const later = new Date(Date.now() + 31 * 24 * 60 * 60 * 1000);
      expect(await admin.discardClosedFiles(later)).toBe(3);
      expect(await publicStatus(kept.id)).toBe(200);
      expect((await mine(bia)).photos[0].hasImage).toBe(false);
    });

    it('a galeria pública tem limite', async () => {
      const items = await order(ana, { items: 30 });
      const now = new Date();
      await prisma.communityPhoto.createMany({
        data: items.map((orderItemId, position) => ({
          customerId: ana,
          orderItemId,
          activeItemId: orderItemId,
          submissionKey: randomUUID(),
          status: 'APPROVED' as const,
          consentVersion: CONSENT.version,
          consentAt: now,
          publishedAt: now,
          position,
          width: 900,
          height: 1200,
        })),
      });
      expect((await gallery()).photos).toHaveLength(24);
      expect((await listing('APPROVED')).items).toHaveLength(24);
      expect((await listing('APPROVED')).total).toBe(30);
    });
  });

  describe('limite geral, revogação e histórico', () => {
    /** Fotos com um arquivo mínimo, para encher o espaço sem passar pelo processamento. */
    const fill = async (customerId: string, count: number, status: 'PENDING' | 'REJECTED') => {
      const items = await order(customerId, { items: count });
      const rows = items.map((orderItemId, index) => ({
        id: randomUUID(),
        customerId,
        orderItemId,
        activeItemId: status === 'PENDING' ? orderItemId : null,
        submissionKey: randomUUID(),
        status,
        consentVersion: CONSENT.version,
        consentAt: new Date(),
        // Pares com o mesmo instante: a continuação não pode pular nem repetir.
        createdAt: new Date(Date.UTC(2026, 0, 1) + Math.floor(index / 2) * 60_000),
        width: 900,
        height: 1200,
      }));
      await prisma.communityPhoto.createMany({ data: rows });
      await prisma.communityPhotoFile.createMany({
        data: rows.map(({ id }) => ({
          photoId: id,
          variant: 'small',
          bytes: new Uint8Array([1]),
        })),
      });
      return rows.map(({ id }) => id);
    };
    const withdraw = (customerId: string, id: string) =>
      request(server())
        .delete(`/community/mine/${id}`)
        .set('Authorization', customerToken(customerId));
    const stored = () => prisma.communityPhoto.count({ where: { files: { some: {} } } });

    it('clientes diferentes ao mesmo tempo nunca passam do limite geral', async () => {
      const [, spare] = await fill(ana, MAX_STORED_PHOTOS - 3, 'REJECTED');
      const people = await Promise.all(
        Array.from({ length: 8 }, (_, index) =>
          prisma.customer.create({
            data: { name: 'Cliente', surname: 'T', email: `c${index}@lab.test`, password: 'x' },
          }),
        ),
      );
      const items = await Promise.all(people.map(async ({ id }) => (await order(id))[0]));
      const results = await Promise.all(people.map(({ id }, index) => send(id, items[index])));
      expect(results.map(({ status }) => status).sort()).toEqual([
        201, 201, 201, 503, 503, 503, 503, 503,
      ]);
      expect(await stored()).toBe(MAX_STORED_PHOTOS);

      // Uma retirada abre uma vaga, e só uma.
      const waiting = people.flatMap(({ id }, index) =>
        results[index].status === 503 ? [{ id, item: items[index] }] : [],
      );
      await withdraw(ana, spare).expect(200);
      const again = await Promise.all(waiting.map(({ id, item }) => send(id, item)));
      expect(again.filter(({ status }) => status === 201)).toHaveLength(1);
      expect(await stored()).toBe(MAX_STORED_PHOTOS);
    }, 60_000);

    it('envio, aprovação e retirada misturados entre clientes não travam', async () => {
      const first = await submitted(ana);
      const second = await submitted(bia);
      const [itemA] = await order(ana);
      const [itemB] = await order(bia);
      const results = await Promise.all([
        send(ana, itemA),
        moderate(first.id, { action: 'approve' }),
        withdraw(bia, second.id),
        send(bia, itemB),
        moderate(second.id, { action: 'approve' }),
        withdraw(ana, first.id),
      ]);
      expect(results.every(({ status }) => [200, 201, 409].includes(status))).toBe(true);
      expect(await publicStatus(first.id)).toBe(404);
      expect(await publicStatus(second.id)).toBe(404);
    });

    it('depois da retirada confirmada nenhuma leitura nova entrega a foto', async () => {
      for (let round = 0; round < 6; round += 1) {
        const { id } = await published();
        let gone = false;
        const reader = async () => {
          for (let turn = 0; turn < 12; turn += 1) {
            const startedAfter = gone;
            const status = await publicStatus(id, 'large');
            if (startedAfter) expect(status).toBe(404);
            else expect([200, 404]).toContain(status);
          }
        };
        const removal = withdraw(ana, id).then(({ status }) => {
          expect(status).toBe(200);
          gone = true;
        });
        await Promise.all([reader(), reader(), removal]);
        expect(await publicStatus(id, 'large')).toBe(404);
        await prisma.communityPhoto.deleteMany();
      }
    });

    it('a seção desligada durante as leituras não entrega mais nada, nem 304', async () => {
      const { id } = await published();
      const path = `/community/photos/${id}/medium`;
      const { etag } = (await request(server()).get(path).expect(200)).headers;
      await prisma.communitySettings.updateMany({ data: { enabled: false } });
      await request(server()).get(path).expect(404);
      await request(server()).get(path).set('If-None-Match', etag).expect(404);
      await prisma.communitySettings.updateMany({ data: { enabled: true } });
      await request(server()).get(path).set('If-None-Match', etag).expect(304);
    });

    it('a cliente alcança e retira qualquer foto de um histórico com mais de 200', async () => {
      const ids = await fill(ana, 235, 'PENDING');
      await fill(bia, 3, 'PENDING');
      await prisma.communitySettings.updateMany({ data: { enabled: false } });

      const start = await mine(ana);
      expect(start.enabled).toBe(false);
      const photos = start.photos.map(({ id }) => id);
      const items = start.items.map(({ id }) => id);
      const read = async (path: string) =>
        (
          await request(server())
            .get(`/community/mine/${path}`)
            .set('Authorization', customerToken(ana))
            .expect(200)
        ).body as { next: string | null; photos: PhotoBody[]; items: { id: string }[] };
      for (let next = start.photosNext; next; ) {
        const page = await read(`photos?after=${next}`);
        photos.push(...page.photos.map(({ id }) => id));
        next = page.next;
      }
      for (let next = start.itemsNext; next; ) {
        const page = await read(`items?after=${next}`);
        items.push(...page.items.map(({ id }) => id));
        next = page.next;
      }
      expect([...photos].sort()).toEqual([...ids].sort());
      expect(items).toHaveLength(235);
      expect(new Set(items).size).toBe(235);

      const oldest = photos[photos.length - 1];
      expect((await withdraw(ana, oldest).expect(200)).body).toMatchObject({ revoked: true });
      expect(await prisma.communityPhotoFile.count({ where: { photoId: oldest } })).toBe(0);
    });

    it('a continuação e a busca por código só enxergam a própria conta', async () => {
      const [foreignPhoto] = await fill(bia, 1, 'PENDING');
      const [own] = await order(ana);
      const row = await prisma.orderItem.findUniqueOrThrow({ where: { id: own } });
      const foreign = await prisma.orderItem.findFirstOrThrow({
        where: { order: { customerId: bia } },
      });
      const get = (path: string) =>
        request(server()).get(`/community/mine/${path}`).set('Authorization', customerToken(ana));
      await get(`photos?after=${foreignPhoto}`).expect(404);
      await get(`items?after=${foreign.id}`).expect(404);
      await get('items?code=%25%25%25%25%25%25%25%25').expect(400);
      expect((await get(`items?code=${foreign.orderId}`).expect(200)).body).toEqual({
        items: [],
        next: null,
      });
      const code = row.orderId.slice(0, 8).toUpperCase();
      const { body } = await get(`items?code=${code}`).expect(200);
      expect((body as Mine).items.map(({ id }) => id)).toEqual([own]);
      await request(server()).get('/community/mine/photos').expect(401);
      await request(server()).get('/community/mine/items').expect(401);
    });
  });

  describe('fotos adicionadas pela administração', () => {
    type Fields = Partial<{
      submissionKey: string;
      consent: string;
      consentVersion: string;
      name: string;
      instagram: string;
      productId: string;
      featured: string;
    }>;
    const publish = (fields: Fields = {}, file: Buffer | null = jpeg, token = adminToken()) => {
      const call = request(server())
        .post('/admin/community/photos')
        .set('Authorization', token)
        .field({
          submissionKey: randomUUID(),
          consent: 'true',
          consentVersion: ADMIN_CONSENT.version,
          featured: 'false',
          ...fields,
        });
      return file ? call.attach('file', file, { filename: 'a.jpg' }) : call;
    };
    const added = async (fields: Fields = {}) =>
      ((await publish(fields).expect(201)).body as { id: string }).id;
    const edit = (id: string, body: object) =>
      request(server())
        .patch(`/admin/community/photos/${id}`)
        .set('Authorization', adminToken())
        .send(body);
    const revoke = (id: string) =>
      request(server())
        .post(`/admin/community/photos/${id}/revocation`)
        .set('Authorization', adminToken());
    const stored = (id: string) => prisma.communityPhoto.findUniqueOrThrow({ where: { id } });
    const consentVersion = ADMIN_CONSENT.version;

    it('publica na hora com todos os campos, sem inventar cliente, compra ou selo', async () => {
      const id = await added({
        name: '  Ana   Paula ',
        instagram: '@Ana.Paula_1',
        productId,
        featured: 'true',
      });
      const [photo] = (await gallery()).photos;
      expect(photo).toEqual({
        id,
        width: 900,
        height: 1200,
        featured: true,
        author: 'Ana Paula',
        instagram: 'ana.paula_1',
        verified: false,
        product: { name: 'Conjunto', slug: 'conjunto' },
      });
      expect(await publicStatus(id)).toBe(200);
      expect(await stored(id)).toMatchObject({
        origin: 'ADMIN',
        customerId: null,
        orderItemId: null,
        consentVersion: null,
        consentAt: null,
        adminConsentVersion: consentVersion,
        adminConsentBy: process.env.ADMIN_EMAIL ?? 'admin',
      });
      expect(await prisma.order.count()).toBe(0);
      expect(await prisma.customer.count()).toBe(2);
      const log = await prisma.adminAuditLog.findFirstOrThrow({ where: { targetId: id } });
      expect(log.action).toBe('community-added');
      expect(log.details).not.toMatch(/paula/i);
    });

    it('publica só com a foto, sem nenhum dado inventado, e apaga os metadados', async () => {
      const id = await added({ name: '  ', instagram: '', productId: '' });
      expect((await gallery()).photos[0]).toMatchObject({
        author: null,
        instagram: null,
        product: null,
        verified: false,
      });
      const { body } = await request(server())
        .get(`/community/photos/${id}/large`)
        .responseType('blob')
        .expect(200);
      const metadata = await sharp(body as Buffer).metadata();
      expect(metadata.format).toBe('webp');
      expect(metadata.exif).toBeUndefined();
    });

    it('exige a sessão do painel em todas as rotas novas', async () => {
      const id = await added();
      for (const token of ['', 'Bearer x', customerToken(ana)]) {
        await publish({}, null, token).expect(401);
        const call = (method: 'patch' | 'post', path: string) =>
          request(server())
            [method](`/admin/community/photos/${id}${path}`)
            .set('Authorization', token)
            .send({ name: null });
        await call('patch', '').expect(401);
        await call('post', '/revocation').expect(401);
      }
      expect(await prisma.communityPhoto.count()).toBe(1);
    });

    it('exige a confirmação vigente, a foto e um produto que exista', async () => {
      await publish({ consent: 'false' }).expect(400);
      await publish({ consentVersion: CONSENT.version }).expect(409);
      await publish({ productId: randomUUID() }).expect(400);
      await publish({}, null).expect(400);
      await publish({}, Buffer.from('<svg onload="alert(1)"/>')).expect(415);
      await publish({}, jpeg.subarray(0, 400)).expect(400);
      expect(await prisma.communityPhoto.count()).toBe(0);
    });

    it('recusa endereço, script e texto que não seja nome ou usuário', async () => {
      for (const instagram of [
        'https://instagram.com/ana',
        'instagram.com/ana',
        'javascript:alert(1)',
        '<b>ana</b>',
        'ana paula',
        '.ana',
        'ana.',
        'a..b',
        '@@ana',
        'a'.repeat(31),
      ]) {
        await publish({ instagram }).expect(400);
      }
      for (const name of ['62 99999-0000', 'ana@lab.test', '<script>', 'https://x.com', '123']) {
        await publish({ name }).expect(400);
      }
      for (const name of ['Ana', "Maria d'Ávila", 'Ana-Clara', 'Maria S. Souza', 'Ana P.']) {
        await added({ name });
      }
    });

    it('o mesmo envio, repetido ou simultâneo, publica uma foto só', async () => {
      const submissionKey = randomUUID();
      const results = await Promise.all(
        Array.from({ length: 4 }, () => publish({ submissionKey, name: 'Ana' })),
      );
      expect(results.map(({ status }) => status)).toEqual([201, 201, 201, 201]);
      expect(new Set(results.map(({ body }) => (body as PhotoBody).id)).size).toBe(1);
      // Dados diferentes na repetição não são descartados em silêncio.
      await publish({ submissionKey, name: 'Bia' }).expect(409);
      expect(await prisma.communityPhoto.count()).toBe(1);
    });

    it('convive com as fotos de clientes na mesma ordem e nas mesmas ações', async () => {
      const customer = await published();
      const first = await added();
      const second = await added();
      const ids = async () => (await gallery()).photos.map(({ id }) => id);
      expect(await ids()).toEqual([second, first, customer.id]);
      const act = (id: string, path: string, method: 'post' | 'patch', body: object) =>
        request(server())
          [method](`/admin/community/photos/${id}/${path}`)
          .set('Authorization', adminToken())
          .send(body);
      await act(first, 'move', 'post', { direction: 'down' }).expect(201);
      expect(await ids()).toEqual([second, customer.id, first]);
      await act(first, 'featured', 'patch', { featured: true }).expect(200);
      expect(await ids()).toEqual([first, second, customer.id]);
      expect((await gallery()).photos.map(({ verified }) => verified)).toEqual([
        false,
        false,
        true,
      ]);

      await moderate(second, { action: 'remove' }).expect(201);
      expect(await ids()).toEqual([first, customer.id]);
      expect(await publicStatus(second)).toBe(404);
      await moderate(second, { action: 'approve' }).expect(409);
      // A lista e a área de cada cliente seguem inteiras.
      expect((await listing('APPROVED')).total).toBe(2);
      expect((await mine(ana)).photos).toHaveLength(1);
    });

    it('produto fora de venda some da foto; produto excluído não a derruba', async () => {
      const id = await added({ productId });
      await prisma.product.update({ where: { id: productId }, data: { stock: 0 } });
      expect((await gallery()).photos[0].product).toBeNull();
      await prisma.product.delete({ where: { id: productId } });
      expect((await gallery()).photos[0]).toMatchObject({ id, product: null });
    });

    it('edita os dados; mostrar nome ou Instagram novo exige confirmar de novo', async () => {
      const id = await added({ name: 'Ana' });
      await edit(id, { instagram: 'ana.fit' }).expect(400);
      await edit(id, { name: 'Bia' }).expect(400);
      await edit(id, { name: 'Bia', consentVersion: 'antigo' }).expect(409);
      await edit(id, { productId: randomUUID() }).expect(400);
      await edit(id, { instagram: 'http://x', consentVersion }).expect(400);
      await edit(id, { name: 'Bia', instagram: '@Bia.Fit', productId, consentVersion }).expect(200);
      expect((await gallery()).photos[0]).toMatchObject({
        author: 'Bia',
        instagram: 'bia.fit',
        product: { slug: 'conjunto' },
      });
      // Apagar não depende de confirmação; campo ausente fica como está.
      await edit(id, { instagram: null }).expect(200);
      expect((await gallery()).photos[0]).toMatchObject({ author: 'Bia', instagram: null });
      await edit(id, { name: '', productId: null }).expect(200);
      expect((await gallery()).photos[0]).toMatchObject({ author: null, product: null });
      expect(await prisma.adminAuditLog.count({ where: { action: 'community-edited' } })).toBe(3);
    });

    it('na foto de cliente, o produto é o da compra e a autorização dela não muda', async () => {
      const { id } = await published();
      const before = await stored(id);
      await edit(id, { productId: null }).expect(400);
      await edit(id, { name: 'Ana Paula', instagram: 'ana', consentVersion }).expect(200);
      expect(await stored(id)).toMatchObject({
        origin: 'CUSTOMER',
        consentVersion: before.consentVersion,
        consentAt: before.consentAt,
        adminConsentVersion: consentVersion,
      });
      expect((await gallery()).photos[0]).toMatchObject({ instagram: 'ana', verified: true });
      // Pendente ainda não foi analisada: primeiro a decisão, depois os dados.
      const pending = await submitted(bia);
      await edit(pending.id, { name: null }).expect(409);
    });

    it('autorização retirada pela cliente: nenhuma ação do painel traz a foto de volta', async () => {
      const { id } = await published();
      await edit(id, { instagram: 'ana', consentVersion }).expect(200);
      await request(server())
        .delete(`/community/mine/${id}`)
        .set('Authorization', customerToken(ana))
        .expect(200);
      await edit(id, { name: 'Ana', consentVersion }).expect(409);
      await edit(id, { name: null }).expect(409);
      await moderate(id, { action: 'approve' }).expect(409);
      await revoke(id).expect(201);
      expect(await stored(id)).toMatchObject({
        status: 'REMOVED',
        removedBy: 'customer',
        instagram: null,
      });
      expect(await publicStatus(id)).toBe(404);
      await expect(
        prisma.communityPhoto.update({
          where: { id },
          data: { status: 'APPROVED', activeItemId: (await stored(id)).orderItemId },
        }),
      ).rejects.toThrow();
    });

    it('retirada pedida à loja apaga arquivos e dados, nas duas origens', async () => {
      const admin = await added({ name: 'Ana', instagram: 'ana', productId });
      const { id: customer } = await published();
      for (const id of [admin, customer]) {
        await revoke(id).expect(201);
        await revoke(id).expect(201);
        expect(await publicStatus(id)).toBe(404);
        expect(await stored(id)).toMatchObject({ status: 'REMOVED', removedBy: 'admin' });
      }
      expect(await prisma.communityPhotoFile.count()).toBe(0);
      expect(await stored(admin)).toMatchObject({ publicName: null, instagram: null });
      expect(
        await prisma.adminAuditLog.count({ where: { action: 'community-consent-revoked' } }),
      ).toBe(2);
      expect((await mine(ana)).photos[0].revoked).toBe(true);
      await revoke(randomUUID()).expect(404);
    });

    it('edição e retirada simultâneas terminam sempre com a foto fora da loja', async () => {
      for (let round = 0; round < 6; round += 1) {
        const { id } = await published();
        const [, edited] = await Promise.all([
          request(server())
            .delete(`/community/mine/${id}`)
            .set('Authorization', customerToken(ana))
            .expect(200),
          edit(id, { instagram: 'ana', consentVersion }),
        ]);
        expect([200, 409]).toContain(edited.status);
        expect(await stored(id)).toMatchObject({ status: 'REMOVED', instagram: null });
        expect(await publicStatus(id)).toBe(404);
      }
    });

    it('painel e clientes ao mesmo tempo dividem o mesmo limite, sem travar', async () => {
      const items = await order(ana, { items: 1 });
      const other = await order(bia, { items: 1 });
      const [seed] = await order(bia, { items: 1 });
      const base = {
        origin: 'ADMIN' as const,
        status: 'REMOVED' as const,
        adminConsentVersion: consentVersion,
        adminConsentAt: new Date(),
        adminConsentBy: 'admin',
        width: 1,
        height: 1,
      };
      const rows = Array.from({ length: MAX_STORED_PHOTOS - 2 }, () => ({
        ...base,
        id: randomUUID(),
        submissionKey: randomUUID(),
      }));
      await prisma.communityPhoto.createMany({ data: rows });
      await prisma.communityPhotoFile.createMany({
        data: rows.map(({ id }) => ({ photoId: id, variant: 'small', bytes: new Uint8Array(1) })),
      });
      const results = await Promise.all([
        publish(),
        publish(),
        send(ana, items[0]),
        send(bia, other[0]),
        send(bia, seed),
      ]);
      const statuses = results.map(({ status }) => status);
      expect(statuses.filter((status) => status === 201)).toHaveLength(2);
      expect(statuses.filter((status) => status === 503)).toHaveLength(3);
      expect(await prisma.communityPhoto.count({ where: { files: { some: {} } } })).toBe(
        MAX_STORED_PHOTOS,
      );
    });

    it('sem versão, a loja da 10.7 recebe só compras verificadas, no formato dela', async () => {
      const customer = await published();
      const id = await added({ name: 'Bia', instagram: 'bia', productId, featured: 'true' });
      for (const path of ['/community', '/community?v=1', '/community?v=2&v=2']) {
        const { body } = await request(server()).get(path).expect(200);
        expect(body).toEqual({
          enabled: true,
          photos: [
            {
              id: customer.id,
              width: 900,
              height: 1200,
              featured: false,
              author: 'Ana',
              product: { name: 'Conjunto', slug: 'conjunto' },
            },
          ],
        });
      }
      const { photos } = await gallery();
      expect(photos.map((photo) => [photo.id, photo.verified])).toEqual([
        [id, false],
        [customer.id, true],
      ]);
      // As administrativas não ocupam as 24 posições da loja antiga.
      await fillAdmin(24, true);
      const { body } = await request(server()).get('/community').expect(200);
      expect((body as GalleryBody).photos).toHaveLength(1);
    });

    const fillAdmin = async (count: number, featured: boolean) => {
      const now = new Date();
      const rows = Array.from({ length: count }, (_, position) => ({
        id: randomUUID(),
        origin: 'ADMIN' as const,
        status: 'APPROVED' as const,
        submissionKey: randomUUID(),
        adminConsentVersion: consentVersion,
        adminConsentAt: now,
        adminConsentBy: 'admin',
        publishedAt: now,
        publicName: 'Foto',
        width: 900,
        height: 1200,
        featured,
        position,
      }));
      await prisma.communityPhoto.createMany({ data: rows });
      return rows.map(({ id }) => id);
    };
    const show = (id: string, leaving: string | null, token = adminToken()) =>
      request(server())
        .post(`/admin/community/photos/${id}/home`)
        .set('Authorization', token)
        .send({ leaving });
    const home = async () =>
      (
        (
          await request(server())
            .get('/admin/community/summary')
            .set('Authorization', adminToken())
            .expect(200)
        ).body as { home: { limit: number; featured: number; last: { id: string } | null } }
      ).home;

    it('24 destacadas: avisa que a nova ficou fora e só a mostra quando pedido', async () => {
      const featured = await fillAdmin(24, true);
      const last = featured[23];
      expect(await home()).toEqual({ limit: 24, featured: 24, last: { id: last, name: 'Foto' } });
      const { body } = await publish().expect(201);
      const { id, onHome } = body as { id: string; onHome: boolean };
      expect(onHome).toBe(false);
      const ids = async () => (await gallery()).photos.map((photo) => photo.id);
      expect(await ids()).toEqual(featured);

      await show(id, last, customerToken(ana)).expect(401);
      await show(id, null).expect(409);
      await show(id, featured[0]).expect(409);
      expect(await ids()).toEqual(featured);
      const shown = await show(id, last).expect(201);
      expect(shown.body).toMatchObject({ onHome: true, featured: true });
      expect(await ids()).toEqual([id, ...featured.slice(0, 23)]);
      // Nenhum destaque existente foi desfeito, e repetir não tira mais ninguém.
      expect(await prisma.communityPhoto.count({ where: { featured: true } })).toBe(25);
      expect(await stored(last)).toMatchObject({ status: 'APPROVED', featured: true });
      await show(id, last).expect(201);
      expect(await ids()).toEqual([id, ...featured.slice(0, 23)]);
    });

    it('com vaga entre as sem destaque, mostrar não destaca a foto', async () => {
      const featured = await fillAdmin(3, true);
      const others = await fillAdmin(25, false);
      const list = async (page: number) =>
        (
          (
            await request(server())
              .get(`/admin/community/photos?status=APPROVED&page=${page}`)
              .set('Authorization', adminToken())
              .expect(200)
          ).body as { items: { id: string; onHome: boolean }[] }
        ).items;
      expect((await list(1)).every(({ onHome }) => onHome)).toBe(true);
      const outside = await list(2);
      expect(outside.map(({ onHome }) => onHome)).toEqual([false, false, false, false]);
      const target = outside[3].id;
      expect((await show(target, others[20]).expect(201)).body).toMatchObject({
        onHome: true,
        featured: false,
      });
      expect((await gallery()).photos.map(({ id }) => id).slice(0, 4)).toEqual([
        ...featured,
        target,
      ]);
    });

    it('a seleção informada ignora fotos cujo pedido deixou de valer', async () => {
      await fillAdmin(24, true);
      const customer = await published();
      await prisma.communityPhoto.update({ where: { id: customer.id }, data: { featured: true } });
      expect((await home()).last?.id).not.toBe(customer.id);
      await prisma.order.updateMany({ data: { status: 'canceled' } });
      const { last } = await home();
      await show(customer.id, last?.id ?? null).expect(409);
      expect((await publish({ featured: 'true' }).expect(201)).body).toMatchObject({
        onHome: true,
      });
    });
  });
});
