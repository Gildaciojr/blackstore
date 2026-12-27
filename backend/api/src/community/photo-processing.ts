import {
  BadRequestException,
  Injectable,
  ServiceUnavailableException,
  UnsupportedMediaTypeException,
} from '@nestjs/common';
import sharp, { type Metadata, type Sharp } from 'sharp';
import { detectImageType } from '../upload/upload.utils';
import { PHOTO_VARIANTS, type PhotoVariant } from './community.rules';

/** Cobre fotos de 48 MP. Acima disso o arquivo é recusado antes de ser decodificado. */
const MAX_PIXELS = 50_000_000;
const MIN_SIDE = 480;
const MAX_RATIO = 2.4;
const MAX_HEIGHT = 1700;

/** Decodificar ocupa memória: no máximo duas fotos por vez, e uma fila curta. */
const MAX_RUNNING = 2;
const MAX_WAITING = 6;

const QUALITY: Record<PhotoVariant, number> = { small: 72, medium: 76, large: 80 };

export type ProcessedPhoto = {
  width: number;
  height: number;
  files: { variant: PhotoVariant; bytes: Buffer }[];
};

// Uma foto por núcleo e nada em cache: o conteúdo é privado e não se repete.
sharp.cache(false);
sharp.concurrency(1);

const UNSUPPORTED = 'Formato não aceito. Envie uma foto em JPEG, PNG ou WebP.';
const DAMAGED = 'Não foi possível ler esta foto. O arquivo pode estar incompleto ou corrompido.';

const HEIC_BRANDS = ['heic', 'heix', 'hevc', 'hevx', 'heim', 'heis', 'mif1', 'msf1'];

const isHeic = (bytes: Buffer) =>
  bytes.toString('latin1', 4, 8) === 'ftyp' &&
  HEIC_BRANDS.includes(bytes.toString('latin1', 8, 12));

@Injectable()
export class PhotoProcessor {
  private running = 0;
  private readonly waiting: (() => void)[] = [];

  /**
   * Regrava a foto do zero. O resultado não leva nada do arquivo recebido além dos pixels:
   * sem EXIF, localização, perfil de cor, miniatura embutida ou conteúdo anexado.
   */
  async process(input: Buffer): Promise<ProcessedPhoto> {
    // A assinatura vem primeiro: nenhum outro formato chega ao decodificador.
    if (!detectImageType(input.subarray(0, 12))) {
      throw new UnsupportedMediaTypeException(
        isHeic(input)
          ? 'Fotos em HEIC não são aceitas. No iPhone, escolha a foto pela galeria ou envie em JPEG.'
          : UNSUPPORTED,
      );
    }

    await this.enter();
    try {
      return await this.convert(input);
    } finally {
      this.leave();
    }
  }

  private open(input: Buffer): Sharp {
    return sharp(input, {
      limitInputPixels: MAX_PIXELS,
      failOn: 'error',
      sequentialRead: true,
    });
  }

  private async convert(input: Buffer): Promise<ProcessedPhoto> {
    this.checkShape(await this.open(input).metadata().catch(this.refuse));

    // Uma única decodificação, já reduzida; as versões menores partem dela.
    const base = await this.open(input)
      .rotate()
      .resize({
        width: PHOTO_VARIANTS.large,
        height: MAX_HEIGHT,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .flatten({ background: '#ffffff' })
      .toColourspace('srgb')
      .raw()
      .toBuffer({ resolveWithObject: true })
      .catch(this.refuse);

    const { width, height, channels } = base.info;
    const files: ProcessedPhoto['files'] = [];
    for (const variant of Object.keys(PHOTO_VARIANTS) as PhotoVariant[]) {
      const bytes = await sharp(base.data, { raw: { width, height, channels } })
        .resize({ width: PHOTO_VARIANTS[variant], withoutEnlargement: true })
        .webp({ quality: QUALITY[variant] })
        .toBuffer();
      files.push({ variant, bytes });
    }
    return { width, height, files };
  }

  /** Só o cabeçalho foi lido até aqui; nenhuma memória foi reservada para os pixels. */
  private checkShape(metadata: Metadata) {
    const { width, height, format, pages } = metadata;
    if (!['jpeg', 'png', 'webp'].includes(format)) {
      throw new UnsupportedMediaTypeException(UNSUPPORTED);
    }
    if ((pages ?? 1) > 1) {
      throw new UnsupportedMediaTypeException('Imagens animadas não são aceitas. Envie uma foto.');
    }
    if (width * height > MAX_PIXELS) {
      throw new BadRequestException('A foto tem dimensões grandes demais. Envie uma versão menor.');
    }
    if (Math.min(width, height) < MIN_SIDE) {
      throw new BadRequestException(
        `A foto é pequena demais. Envie uma com pelo menos ${MIN_SIDE} pixels em cada lado.`,
      );
    }
    if (Math.max(width, height) / Math.min(width, height) > MAX_RATIO) {
      throw new BadRequestException('A foto é estreita demais para a galeria. Escolha outra.');
    }
  }

  private readonly refuse = (error: unknown): never => {
    if (error instanceof Error && /pixel limit/i.test(error.message)) {
      throw new BadRequestException('A foto tem dimensões grandes demais. Envie uma versão menor.');
    }
    throw new BadRequestException(DAMAGED);
  };

  private async enter() {
    if (this.running < MAX_RUNNING) {
      this.running += 1;
      return;
    }
    if (this.waiting.length >= MAX_WAITING) {
      throw new ServiceUnavailableException(
        'Muitas fotos chegaram ao mesmo tempo. Tente de novo em instantes.',
      );
    }
    // Quem sai passa a própria vaga adiante; o total em andamento não muda.
    await new Promise<void>((resolve) => this.waiting.push(resolve));
  }

  private leave() {
    const next = this.waiting.shift();
    if (next) next();
    else this.running -= 1;
  }
}
