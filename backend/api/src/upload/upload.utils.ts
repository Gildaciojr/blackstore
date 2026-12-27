import { BadRequestException } from '@nestjs/common';
import { open, unlink } from 'fs/promises';
import { extname } from 'path';

export const MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024;

const INVALID_IMAGE_MESSAGE = 'Formato inválido. Envie JPG, JPEG, PNG ou WEBP.';

const MIME_BY_EXTENSION = new Map([
  ['.jpg', 'image/jpeg'],
  ['.jpeg', 'image/jpeg'],
  ['.png', 'image/png'],
  ['.webp', 'image/webp'],
]);

/** MIME esperado para o nome do arquivo; undefined quando a extensão não é aceita. */
function expectedMimeType(filename: string) {
  return MIME_BY_EXTENSION.get(extname(filename).toLowerCase());
}

export function productImageFilename(
  _req: Express.Request,
  file: Express.Multer.File,
  callback: (error: Error | null, filename: string) => void,
) {
  const unique = `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
  const extension = extname(file.originalname);
  callback(null, `product-${unique}${extension}`);
}

export function imageFileFilter(
  _req: Express.Request,
  file: Express.Multer.File,
  callback: (error: Error | null, acceptFile: boolean) => void,
) {
  if (expectedMimeType(file.originalname) === file.mimetype) {
    callback(null, true);
    return;
  }

  callback(new BadRequestException(INVALID_IMAGE_MESSAGE), false);
}

export function detectImageType(header: Buffer) {
  if (header.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) {
    return 'image/jpeg';
  }

  if (header.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return 'image/png';
  }

  if (header.toString('ascii', 0, 4) === 'RIFF' && header.toString('ascii', 8, 12) === 'WEBP') {
    return 'image/webp';
  }

  return undefined;
}

/**
 * Extensão e MIME são informados pelo remetente: exige que a assinatura do
 * arquivo gravado corresponda aos dois e remove o arquivo quando não corresponde.
 *
 * Limitação: só os primeiros bytes são lidos. A imagem não é decodificada, então
 * um arquivo truncado, corrompido ou com conteúdo anexado ainda é aceito.
 */
export async function assertImageContent(file: { path: string; mimetype: string }) {
  const header = Buffer.alloc(12);
  const handle = await open(file.path, 'r');

  try {
    await handle.read(header, 0, header.length, 0);
  } finally {
    await handle.close();
  }

  const detected = detectImageType(header);

  if (!detected || detected !== file.mimetype || detected !== expectedMimeType(file.path)) {
    await unlink(file.path);
    throw new BadRequestException(INVALID_IMAGE_MESSAGE);
  }
}
