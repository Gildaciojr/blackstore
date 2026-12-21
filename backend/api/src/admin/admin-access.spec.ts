import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { afterAll, beforeAll, describe, expect, it, jest } from '@jest/globals';
import * as jwt from 'jsonwebtoken';
import { mkdirSync, readdirSync, rmSync } from 'fs';
import { Server } from 'http';
import { join } from 'path';
import { tmpdir } from 'os';
import request from 'supertest';
import { CategoriesController } from '../categories/categories.controller';
import { CategoriesService } from '../categories/categories.service';
import { CouponsController } from '../coupons/coupons.controller';
import { CouponsService } from '../coupons/coupons.service';
import { HomeSectionsController } from '../home-sections/home-sections.controller';
import { HomeSectionsService } from '../home-sections/home-sections.service';
import { MediaController } from '../media/media.controller';
import { MediaService } from '../media/media.service';
import { UploadService } from '../upload/upload.service';
import { WeeklyBestSellersController } from '../weekly-best-sellers/weekly-best-sellers.controller';
import { WeeklyBestSellersService } from '../weekly-best-sellers/weekly-best-sellers.service';

type Method = 'get' | 'post' | 'patch' | 'delete';

const protectedRoutes: Array<[Method, string]> = [
  ['get', '/admin/coupons'],
  ['post', '/admin/coupons'],
  ['patch', '/admin/coupons/1'],
  ['delete', '/admin/coupons/1'],
  ['post', '/categories'],
  ['post', '/weekly-best-sellers'],
  ['post', '/admin/home-sections/HERO'],
  ['post', '/media/upload'],
  ['delete', '/media/1'],
  ['post', '/upload/product'],
];

const publicRoutes = [
  '/categories',
  '/categories/fitness',
  '/coupons-featured',
  '/coupons/OK',
  '/home',
  '/media',
  '/media/banner',
  '/weekly-best-sellers',
];

// Imagens reais de 4x4 pixels, geradas com Pillow.
const fromBase64 = (value: string) => Buffer.from(value, 'base64');
const jpg = fromBase64(
  '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDABALDA4MChAODQ4SERATGCgaGBYWGDEjJR0oOjM9PDkzODdASFxOQERX' +
    'RTc4UG1RV19iZ2hnPk1xeXBkeFxlZ2P/2wBDARESEhgVGC8aGi9jQjhCY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2Nj' +
    'Y2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2P/wAARCAAEAAQDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAA' +
    'AAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAk' +
    'M2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKT' +
    'lJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QA' +
    'HwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdh' +
    'cRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hp' +
    'anN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk' +
    '5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDWooorwDtP/9k=',
);
const png = fromBase64(
  'iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAIAAAAmkwkpAAAAFElEQVR4nGO8st6cAQaYGJAAbg4AV/UBwow5wP0A' +
    'AAAASUVORK5CYII=',
);
const webp = fromBase64('UklGRh4AAABXRUJQVlA4TBEAAAAvA8AAAAfQ11L3pv+BiOh/AAA=');

describe('Acesso administrativo e uploads', () => {
  const workDir = join(tmpdir(), `blackstore-access-${process.pid}`);
  const originalCwd = process.cwd();
  const originalSecret = process.env.ADMIN_JWT_SECRET;
  let app: INestApplication;

  const adminToken = () => jwt.sign({ role: 'admin' }, 'test-admin-secret');
  const stored = () =>
    ['media', 'products'].flatMap((folder) => readdirSync(join(workDir, 'uploads', folder)));

  const stub = () => jest.fn(() => Promise.resolve({ ok: true }));
  const coupons = {
    create: stub(),
    findAll: stub(),
    update: stub(),
    delete: stub(),
    getFeatured: stub(),
    findByCode: jest.fn(() =>
      Promise.resolve({ active: true, expiresAt: new Date('2099-01-01'), used: 0, maxUses: 1 }),
    ),
  };

  beforeAll(async () => {
    mkdirSync(join(workDir, 'uploads', 'media'), { recursive: true });
    mkdirSync(join(workDir, 'uploads', 'products'), { recursive: true });
    process.chdir(workDir);
    process.env.ADMIN_JWT_SECRET = 'test-admin-secret';

    // O destino de /upload/product é resolvido na carga do módulo: carregar só após o chdir.
    const { UploadController } = jest.requireActual<typeof import('../upload/upload.controller')>(
      '../upload/upload.controller',
    );

    const moduleRef = await Test.createTestingModule({
      controllers: [
        CategoriesController,
        CouponsController,
        HomeSectionsController,
        MediaController,
        UploadController,
        WeeklyBestSellersController,
      ],
      providers: [
        {
          provide: CategoriesService,
          useValue: { create: stub(), findAll: stub(), findBySlug: stub() },
        },
        { provide: CouponsService, useValue: coupons },
        { provide: HomeSectionsService, useValue: { getHome: stub(), setSection: stub() } },
        { provide: MediaService, useValue: { create: stub(), findAll: stub(), delete: stub() } },
        { provide: UploadService, useClass: UploadService },
        { provide: WeeklyBestSellersService, useValue: { findAll: stub(), setRanking: stub() } },
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    await app.close();
    process.chdir(originalCwd);
    if (originalSecret === undefined) {
      delete process.env.ADMIN_JWT_SECRET;
    } else {
      process.env.ADMIN_JWT_SECRET = originalSecret;
    }
    rmSync(workDir, { recursive: true, force: true });
  });

  const call = (method: Method, path: string, token?: string) => {
    const test = request(app.getHttpServer() as Server)[method](path);
    return token ? test.set('Authorization', `Bearer ${token}`) : test;
  };

  it.each(protectedRoutes)('%s %s recusa acesso sem token de administrador', async (m, path) => {
    const invalid = [
      undefined,
      'token-invalido',
      jwt.sign({ userId: 'cliente' }, 'customer-secret'),
      jwt.sign({ userId: 'cliente' }, 'test-admin-secret'),
      jwt.sign({ role: 'admin' }, 'test-admin-secret', { expiresIn: -10 }),
    ];

    for (const token of invalid) {
      await call(m, path, token).expect(401);
    }
  });

  it.each(protectedRoutes.filter(([, path]) => !path.includes('upload')))(
    '%s %s aceita o token administrativo',
    async (m, path) => {
      const response = await call(m, path, adminToken());
      expect([200, 201]).toContain(response.status);
    },
  );

  it.each(publicRoutes)('GET %s continua público', async (path) => {
    await call('get', path).expect(200);
  });

  describe.each(['/upload/product', '/media/upload'])('%s', (path) => {
    const upload = (content: Buffer, filename: string, contentType: string) =>
      call('post', path, adminToken())
        .field('type', 'banner')
        .attach('file', content, { filename, contentType });

    it.each([
      ['foto.jpg', 'image/jpeg', jpg],
      ['foto.jpeg', 'image/jpeg', jpg],
      ['foto.png', 'image/png', png],
      ['FOTO.PNG', 'image/png', png],
      ['foto.webp', 'image/webp', webp],
    ])('aceita %s (%s)', async (filename, contentType, content) => {
      await upload(content, filename, contentType).expect(201);
    });

    it.each([
      ['extensão diferente do MIME', 'foto.jpg', 'image/png', png],
      ['MIME diferente da extensão', 'foto.png', 'image/webp', png],
      ['PNG declarado como JPG', 'foto.jpg', 'image/jpeg', png],
      ['JPG declarado como WEBP', 'foto.webp', 'image/webp', jpg],
      ['WEBP declarado como PNG', 'foto.png', 'image/png', webp],
    ])('recusa %s e não deixa o arquivo no disco', async (_, filename, contentType, content) => {
      const before = stored().length;
      await upload(content, filename, contentType).expect(400);
      expect(stored()).toHaveLength(before);
    });

    it.each([
      ['a.html', 'text/html'],
      ['a.svg', 'image/svg+xml'],
      ['a.html', 'image/png'],
      ['a.jpgx', 'image/jpeg'],
    ])('recusa %s (%s)', async (filename, contentType) => {
      await upload(png, filename, contentType).expect(400);
    });

    it('recusa conteúdo que não é imagem e não deixa o arquivo no disco', async () => {
      const before = stored().length;
      await upload(Buffer.from('<script>alert(1)</script>'), 'a.png', 'image/png').expect(400);
      expect(stored()).toHaveLength(before);
    });

    it('recusa arquivo acima de 5 MB', async () => {
      const big = Buffer.concat([png, Buffer.alloc(5 * 1024 * 1024)]);
      await upload(big, 'grande.png', 'image/png').expect(413);
    });

    it('recusa requisição sem arquivo', async () => {
      await call('post', path, adminToken()).expect(400);
    });
  });
});
