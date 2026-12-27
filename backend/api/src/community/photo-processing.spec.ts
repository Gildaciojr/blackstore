import { beforeAll, describe, expect, it } from '@jest/globals';
import { HttpException } from '@nestjs/common';
import { deflateSync, crc32 } from 'node:zlib';
import sharp from 'sharp';
import { PhotoProcessor } from './photo-processing';

const processor = new PhotoProcessor();

/** Metade esquerda vermelha, direita azul: permite conferir a orientação. */
const split = (width: number, height: number) =>
  sharp({ create: { width, height, channels: 3, background: '#0000ff' } }).composite([
    {
      input: {
        create: {
          width: Math.floor(width / 2),
          height,
          channels: 3,
          background: '#ff0000',
        },
      },
      left: 0,
      top: 0,
    },
  ]);

const failure = async (input: Buffer) => {
  try {
    await processor.process(input);
  } catch (error) {
    if (error instanceof HttpException) return { status: error.getStatus(), text: error.message };
    throw error;
  }
  throw new Error('A foto deveria ter sido recusada');
};

const chunk = (type: string, data: Buffer) => {
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const size = Buffer.alloc(4);
  size.writeUInt32BE(data.length);
  const check = Buffer.alloc(4);
  check.writeUInt32BE(crc32(body));
  return Buffer.concat([size, body, check]);
};

/** PNG minúsculo que declara dimensões enormes. */
const bomb = (side: number) => {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(side, 0);
  header.writeUInt32BE(side, 4);
  header.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(Buffer.alloc(1024))),
    chunk('IEND', Buffer.alloc(0)),
  ]);
};

describe('PhotoProcessor', () => {
  let jpeg: Buffer;

  beforeAll(async () => {
    jpeg = await split(1600, 2000).jpeg().toBuffer();
  });

  it.each(['jpeg', 'png', 'webp'] as const)('aceita %s e gera as três versões', async (format) => {
    const input = await split(1600, 2000).toFormat(format).toBuffer();
    const photo = await processor.process(input);
    expect([photo.width, photo.height]).toEqual([1280, 1600]);
    const sizes = await Promise.all(
      photo.files.map(async ({ variant, bytes }) => {
        const { format: kind, width, height } = await sharp(bytes).metadata();
        return [variant, kind, width, height];
      }),
    );
    expect(sizes).toEqual([
      ['small', 'webp', 320, 400],
      ['medium', 'webp', 640, 800],
      ['large', 'webp', 1280, 1600],
    ]);
  });

  it('corrige a orientação e remove EXIF, GPS e perfil de cor', async () => {
    const input = await split(1200, 900)
      .withIccProfile('p3')
      .withExif({
        IFD0: { Make: 'Aparelho' },
        IFD3: { GPSLatitudeRef: 'S', GPSLatitude: '16/1 40/1 0/1' },
      })
      .withMetadata({ orientation: 6 })
      .jpeg()
      .toBuffer();
    const before = await sharp(input).metadata();
    expect(before.exif?.length).toBeGreaterThan(0);
    expect(before.orientation).toBe(6);

    const photo = await processor.process(input);
    expect([photo.width, photo.height]).toEqual([900, 1200]);
    for (const { bytes } of photo.files) {
      const after = await sharp(bytes).metadata();
      expect([after.exif, after.xmp, after.iptc, after.icc, after.orientation]).toEqual(
        Array(5).fill(undefined),
      );
      expect(bytes.includes('Aparelho')).toBe(false);
      expect(bytes.includes('EXIF')).toBe(false);
    }
    // Orientação 6 gira 90° no sentido horário: a esquerda vai para cima.
    const { data, info } = await sharp(photo.files[0].bytes)
      .raw()
      .toBuffer({ resolveWithObject: true });
    const bottom = (info.height - 5) * info.width * info.channels;
    expect(data[0]).toBeGreaterThan(200);
    expect(data[bottom]).toBeLessThan(60);
  });

  it('descarta conteúdo anexado ao fim do arquivo', async () => {
    const payload = Buffer.from('<?php echo "x"; ?>PK\u0003\u0004');
    const photo = await processor.process(Buffer.concat([jpeg, payload]));
    expect(photo.files.some(({ bytes }) => bytes.includes('<?php'))).toBe(false);
  });

  it('não amplia uma foto menor que o destino', async () => {
    const photo = await processor.process(await split(600, 700).jpeg().toBuffer());
    expect([photo.width, photo.height]).toEqual([600, 700]);
  });

  it.each([
    ['SVG', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="900" height="900"/>')],
    ['SVG com declaração', Buffer.from('<?xml version="1.0"?><svg/>')],
    ['executável', Buffer.concat([Buffer.from('MZ'), Buffer.alloc(600)])],
    ['ELF', Buffer.concat([Buffer.from('\u007fELF'), Buffer.alloc(600)])],
    ['PDF', Buffer.from('%PDF-1.7 conteúdo')],
    ['HTML', Buffer.from('<html><script>alert(1)</script></html>')],
    ['arquivo vazio', Buffer.alloc(0)],
  ])('recusa %s', async (_name, input) => {
    expect((await failure(input)).status).toBe(415);
  });

  it('recusa GIF e explica o HEIC', async () => {
    const gif = await split(600, 600).gif().toBuffer();
    expect((await failure(gif)).status).toBe(415);
    const heic = Buffer.concat([
      Buffer.from([0, 0, 0, 24]),
      Buffer.from('ftypheic'),
      Buffer.alloc(40),
    ]);
    expect((await failure(heic)).text).toContain('HEIC');
  });

  it.each([
    ['cortado', (input: Buffer) => input.subarray(0, Math.floor(input.length / 2))],
    ['só com a assinatura', (input: Buffer) => input.subarray(0, 12)],
    [
      'com assinatura de JPEG e texto dentro',
      () => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from('a'.repeat(900))]),
    ],
  ])('recusa arquivo %s', async (_name, damage) => {
    expect((await failure(damage(jpeg))).status).toBe(400);
  });

  it('recusa dimensões abusivas sem decodificar', async () => {
    const before = process.memoryUsage().rss;
    const input = bomb(30_000);
    expect(input.length).toBeLessThan(2000);
    expect((await failure(input)).status).toBe(400);
    expect((await failure(bomb(200_000))).status).toBe(400);
    expect(process.memoryUsage().rss - before).toBeLessThan(80 * 1024 * 1024);
  });

  it('recusa foto pequena, estreita ou animada', async () => {
    expect((await failure(await split(300, 900).jpeg().toBuffer())).text).toContain('pequena');
    expect((await failure(await split(500, 1500).jpeg().toBuffer())).text).toContain('estreita');
    const frames = await sharp({
      create: { width: 600, height: 1200, channels: 3, background: '#111111' },
    })
      .raw()
      .toBuffer();
    frames.fill(255, 0, 600 * 600 * 3);
    const animated = await sharp(frames, {
      raw: { width: 600, height: 1200, channels: 3, pageHeight: 600 },
    })
      .webp()
      .toBuffer();
    expect((await failure(animated)).status).toBe(415);
  });

  it('atende uma fila curta e recusa o excesso', async () => {
    const results = await Promise.allSettled(
      Array.from({ length: 12 }, () => processor.process(jpeg)),
    );
    expect(results.filter(({ status }) => status === 'fulfilled')).toHaveLength(8);
    await expect(processor.process(jpeg)).resolves.toBeDefined();
  });
});
