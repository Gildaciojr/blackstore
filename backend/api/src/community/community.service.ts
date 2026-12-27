import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { CommunityPhotoStatus, Prisma } from '@prisma/client';
import { commerceRules, publicProduct } from '../commerce/commerce';
import { PrismaService } from '../prisma/prisma.service';
import { publicAuthor, verifiedOrder } from '../reviews/reviews.service';
import {
  CONSENT,
  MAX_PER_DAY,
  MAX_PER_ITEM,
  MAX_STORED_PHOTOS,
  PUBLIC_LIMIT,
  type PhotoVariant,
} from './community.rules';
import type { MyItemsDto, MyPhotosDto, SubmitPhotoDto } from './dto/community.dto';
import { PhotoProcessor } from './photo-processing';

const DAY_MS = 24 * 60 * 60 * 1000;
/** A área da cliente chega por partes; nada fica fora do alcance dela. */
const ITEMS_PAGE = 200;
const PHOTOS_PAGE = 30;

const NOT_ELIGIBLE =
  'Este item não está liberado para foto. O envio vale para pedidos seus, pagos e entregues.';

/** Aprovada, com autorização vigente e compra que continua paga e entregue. */
const PUBLIC_PHOTO = {
  status: CommunityPhotoStatus.APPROVED,
  consentRevokedAt: null,
  orderItem: { order: { status: 'delivered', payment: { is: { status: 'paid' } } } },
} satisfies Prisma.CommunityPhotoWhereInput;

const MINE = {
  id: true,
  status: true,
  orderItemId: true,
  publicName: true,
  rejectionReason: true,
  moderationNote: true,
  removedBy: true,
  consentRevokedAt: true,
  createdAt: true,
  publishedAt: true,
  width: true,
  height: true,
  orderItem: { select: { size: true, orderId: true, product: { select: { name: true } } } },
  _count: { select: { files: true } },
} satisfies Prisma.CommunityPhotoSelect;

const SHAREABLE = {
  id: true,
  size: true,
  order: { select: { id: true, createdAt: true } },
  product: { select: { name: true, image: true } },
  communityPhotos: { select: { activeItemId: true } },
} satisfies Prisma.OrderItemSelect;

type ShareableRow = Prisma.OrderItemGetPayload<{ select: typeof SHAREABLE }>;

const presentItem = ({ communityPhotos, order, ...item }: ShareableRow) => ({
  ...item,
  orderId: order.id,
  orderedAt: order.createdAt,
  state: communityPhotos.some((photo) => photo.activeItemId !== null)
    ? 'sent'
    : communityPhotos.length >= MAX_PER_ITEM
      ? 'limit'
      : 'available',
});

/** Uma linha a mais que a página diz se existe continuação. */
const pageOf = <Row extends { id: string }>(rows: Row[], size: number) => ({
  rows: rows.slice(0, size),
  next: rows.length > size ? rows[size - 1].id : null,
});

type MineRow = Prisma.CommunityPhotoGetPayload<{ select: typeof MINE }>;

const presentMine = ({ orderItem, _count, removedBy, consentRevokedAt, ...photo }: MineRow) => ({
  ...photo,
  removedByStore: removedBy === 'admin',
  revoked: consentRevokedAt !== null,
  hasImage: _count.files > 0,
  orderId: orderItem.orderId,
  product: { name: orderItem.product.name, size: orderItem.size },
});

/** Fila por cliente: dois envios simultâneos da mesma conta são conferidos um por vez. */
const lockCustomer = (tx: Prisma.TransactionClient, customerId: string) =>
  tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`community:${customerId}`}, 0))`;

/**
 * Vaga no espaço comum a todas as clientes, segurada até o fim da gravação. É sempre a última
 * trava do envio, depois da trava da cliente; retirada e moderação não usam nenhuma das duas.
 */
const lockStorage = (tx: Prisma.TransactionClient) =>
  tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended('community-storage', 0))`;

@Injectable()
export class CommunityService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly processor: PhotoProcessor,
  ) {}

  async isEnabled() {
    const settings = await this.prisma.communitySettings.findUnique({ where: { id: 1 } });
    return settings?.enabled ?? true;
  }

  /** Galeria pública: nada que identifique a cliente ou o pedido sai daqui. */
  async gallery() {
    if (!(await this.isEnabled())) return { enabled: false, photos: [] };

    const [rules, rows] = await Promise.all([
      commerceRules(this.prisma),
      this.prisma.communityPhoto.findMany({
        where: PUBLIC_PHOTO,
        orderBy: [{ featured: 'desc' }, { position: 'asc' }, { id: 'asc' }],
        take: PUBLIC_LIMIT,
        select: {
          id: true,
          publicName: true,
          width: true,
          height: true,
          featured: true,
          orderItem: { select: { product: { include: { variants: true } } } },
        },
      }),
    ]);

    return {
      enabled: true,
      photos: rows.map(({ orderItem, publicName, ...photo }) => {
        const product = publicProduct(rules, orderItem.product);
        return {
          ...photo,
          author: publicName,
          // Peça fora da loja ou esgotada: o nome continua, o endereço não vai.
          product: { name: product.name, slug: product.available ? product.slug : null },
        };
      }),
    };
  }

  /** A situação é conferida a cada leitura: retirada a foto, o endereço deixa de responder. */
  async publicPhotoExists(id: string) {
    const found = await this.prisma.communityPhoto.findFirst({
      where: { ...PUBLIC_PHOTO, id },
      select: { id: true },
    });
    // A chave da seção vem por último: desligada durante a leitura, a foto já não sai.
    return found !== null && (await this.isEnabled());
  }

  /** A mesma consulta confere a situação e traz a foto: nada muda entre uma coisa e outra. */
  async readPublic(photoId: string, variant: PhotoVariant) {
    const file = await this.prisma.communityPhotoFile.findFirst({
      where: { photoId, variant, photo: { is: PUBLIC_PHOTO } },
      select: { bytes: true },
    });
    if (!file || !(await this.isEnabled())) throw new NotFoundException('Foto indisponível');
    return Buffer.from(file.bytes);
  }

  /** Só para o painel, que confere a sessão antes: não verifica a situação da foto. */
  async readFile(photoId: string, variant: PhotoVariant) {
    const file = await this.prisma.communityPhotoFile.findUnique({
      where: { photoId_variant: { photoId, variant } },
    });
    if (!file) throw new NotFoundException('Foto indisponível');
    return Buffer.from(file.bytes);
  }

  async readMine(customerId: string, id: string, variant: PhotoVariant) {
    const file = await this.prisma.communityPhotoFile.findFirst({
      where: { photoId: id, variant, photo: { is: { customerId } } },
      select: { bytes: true },
    });
    if (!file) throw new NotFoundException('Foto não encontrada');
    return Buffer.from(file.bytes);
  }

  /** Compras liberadas para foto e as fotos já enviadas por esta conta, a primeira parte. */
  async mine(customerId: string) {
    const [enabled, items, photos] = await Promise.all([
      this.isEnabled(),
      this.myItems(customerId, {}),
      this.myPhotos(customerId, {}),
    ]);
    return {
      enabled,
      consent: CONSENT,
      items: items.items,
      itemsNext: items.next,
      photos: photos.photos,
      photosNext: photos.next,
    };
  }

  /** Continuação da lista, ou as peças de um pedido procurado pelo código. */
  async myItems(customerId: string, { after, code }: MyItemsDto) {
    const verified = verifiedOrder(customerId);
    const last =
      after === undefined
        ? null
        : await this.prisma.orderItem.findFirst({
            where: { id: after, order: { customerId } },
            select: { id: true, order: { select: { createdAt: true } } },
          });
    if (after !== undefined && !last) throw new NotFoundException('Compra não encontrada');

    const found = await this.prisma.orderItem.findMany({
      where: {
        order: { ...verified, ...(code && { id: { startsWith: code.toLowerCase() } }) },
        ...(last && {
          OR: [
            { order: { createdAt: { lt: last.order.createdAt } } },
            { order: { createdAt: last.order.createdAt }, id: { gt: last.id } },
          ],
        }),
      },
      orderBy: [{ order: { createdAt: 'desc' } }, { id: 'asc' }],
      take: ITEMS_PAGE + 1,
      select: SHAREABLE,
    });
    const { rows, next } = pageOf(found, ITEMS_PAGE);
    return { items: rows.map(presentItem), next };
  }

  /** Todas as fotos já enviadas, inclusive de pedidos que mudaram e com a seção desligada. */
  async myPhotos(customerId: string, { after }: MyPhotosDto) {
    const last =
      after === undefined
        ? null
        : await this.prisma.communityPhoto.findFirst({
            where: { id: after, customerId },
            select: { id: true, createdAt: true },
          });
    if (after !== undefined && !last) throw new NotFoundException('Foto não encontrada');

    const found = await this.prisma.communityPhoto.findMany({
      where: {
        customerId,
        ...(last && {
          OR: [
            { createdAt: { lt: last.createdAt } },
            { createdAt: last.createdAt, id: { gt: last.id } },
          ],
        }),
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      take: PHOTOS_PAGE + 1,
      select: MINE,
    });
    const { rows, next } = pageOf(found, PHOTOS_PAGE);
    return { photos: rows.map(presentMine), next };
  }

  /** Mesma resposta para item inexistente, de outra pessoa ou ainda não entregue. */
  async requireEligible(customerId: string, orderItemId: string) {
    const item = await this.findEligible(this.prisma, customerId, orderItemId);
    if (!item) throw new ForbiddenException(NOT_ELIGIBLE);
  }

  private findEligible(
    client: PrismaService | Prisma.TransactionClient,
    customerId: string,
    orderItemId: string,
  ) {
    return client.orderItem.findFirst({
      where: { id: orderItemId, order: verifiedOrder(customerId) },
      select: { id: true, order: { select: { customer: { select: { name: true } } } } },
    });
  }

  private async findSubmission(
    client: PrismaService | Prisma.TransactionClient,
    customerId: string,
    orderItemId: string,
    submissionKey: string,
  ) {
    const found = await client.communityPhoto.findUnique({
      where: { customerId_submissionKey: { customerId, submissionKey } },
      select: MINE,
    });
    if (found && found.orderItemId !== orderItemId) {
      throw new ConflictException('Este envio já foi usado em outro produto. Comece de novo.');
    }
    return found && presentMine(found);
  }

  async submit(customerId: string, orderItemId: string, dto: SubmitPhotoDto, input: Buffer) {
    if (dto.consentVersion !== CONSENT.version) {
      throw new ConflictException(
        'O texto da autorização foi atualizado. Recarregue a página e leia antes de enviar.',
      );
    }
    // A resposta de um envio anterior pode ter se perdido no caminho.
    const repeated = await this.findSubmission(
      this.prisma,
      customerId,
      orderItemId,
      dto.submissionKey,
    );
    if (repeated) return repeated;
    if (!(await this.isEnabled())) {
      throw new ServiceUnavailableException('O envio de fotos está pausado no momento.');
    }

    const photo = await this.processor.process(input);

    return this.prisma.$transaction(async (tx) => {
      await lockCustomer(tx, customerId);
      const saved = await this.findSubmission(tx, customerId, orderItemId, dto.submissionKey);
      if (saved) return saved;

      const item = await this.findEligible(tx, customerId, orderItemId);
      if (!item) throw new ForbiddenException(NOT_ELIGIBLE);
      await this.checkLimits(tx, customerId, orderItemId);
      await this.reserveStorage(tx);

      const created = await tx.communityPhoto.create({
        data: {
          customerId,
          orderItemId,
          activeItemId: orderItemId,
          submissionKey: dto.submissionKey,
          publicName: dto.showName === 'true' ? publicAuthor(item.order.customer.name) : null,
          consentVersion: CONSENT.version,
          consentAt: new Date(),
          width: photo.width,
          height: photo.height,
          files: {
            create: photo.files.map(({ variant, bytes }) => ({
              variant,
              bytes: new Uint8Array(bytes),
            })),
          },
        },
        select: MINE,
      });
      return presentMine(created);
    });
  }

  private async checkLimits(tx: Prisma.TransactionClient, customerId: string, orderItemId: string) {
    const [forItem, today] = await Promise.all([
      tx.communityPhoto.findMany({ where: { orderItemId }, select: { activeItemId: true } }),
      tx.communityPhoto.count({
        where: { customerId, createdAt: { gt: new Date(Date.now() - DAY_MS) } },
      }),
    ]);
    if (forItem.some((photo) => photo.activeItemId !== null)) {
      throw new ConflictException('Você já enviou uma foto deste item.');
    }
    if (forItem.length >= MAX_PER_ITEM) {
      throw new BadRequestException('Este item atingiu o limite de envios.');
    }
    if (today >= MAX_PER_DAY) {
      throw new BadRequestException('Você atingiu o limite de fotos de hoje. Tente amanhã.');
    }
  }

  /** Conta só depois de ter a trava: a gravação anterior, de qualquer cliente, já aparece. */
  private async reserveStorage(tx: Prisma.TransactionClient) {
    await lockStorage(tx);
    const stored = await tx.communityPhoto.count({ where: { files: { some: {} } } });
    if (stored >= MAX_STORED_PHOTOS) {
      throw new ServiceUnavailableException('O envio de fotos está pausado no momento.');
    }
  }

  /** A cliente retira a autorização: a foto sai da loja e os arquivos são apagados juntos. */
  async withdraw(customerId: string, id: string) {
    return this.prisma.$transaction(async (tx) => {
      // Trava a linha: uma aprovação no mesmo instante espera e encontra a foto já retirada.
      await tx.$queryRaw`SELECT "id" FROM "CommunityPhoto" WHERE "id" = ${id} FOR UPDATE`;
      const photo = await tx.communityPhoto.findFirst({
        where: { id, customerId },
        select: MINE,
      });
      if (!photo) throw new NotFoundException('Foto não encontrada');
      if (photo.consentRevokedAt) return presentMine(photo);

      const now = new Date();
      const open =
        photo.status === CommunityPhotoStatus.PENDING ||
        photo.status === CommunityPhotoStatus.APPROVED;
      await tx.communityPhotoFile.deleteMany({ where: { photoId: id } });
      const updated = await tx.communityPhoto.update({
        where: { id },
        data: {
          consentRevokedAt: now,
          featured: false,
          // Recusada ou retirada pela loja mantém a situação; só a autorização e os arquivos saem.
          ...(open && {
            status: CommunityPhotoStatus.REMOVED,
            activeItemId: null,
            removedAt: now,
            removedBy: 'customer',
          }),
        },
        select: MINE,
      });
      return presentMine(updated);
    });
  }
}
