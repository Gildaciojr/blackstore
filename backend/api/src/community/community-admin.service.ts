import {
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { CommunityPhotoStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CLOSED_PHOTO_DAYS, MAX_STORED_PHOTOS } from './community.rules';
import type { ListPhotosDto, ModeratePhotoDto, MovePhotoDto } from './dto/community.dto';

const PAGE_SIZE = 24;
const DAY_MS = 24 * 60 * 60 * 1000;

const LISTED = {
  id: true,
  status: true,
  publicName: true,
  consentVersion: true,
  consentAt: true,
  consentRevokedAt: true,
  width: true,
  height: true,
  featured: true,
  rejectionReason: true,
  moderationNote: true,
  moderatedAt: true,
  publishedAt: true,
  removedAt: true,
  removedBy: true,
  createdAt: true,
  customer: { select: { id: true, name: true, surname: true } },
  orderItem: {
    select: {
      size: true,
      quantity: true,
      product: { select: { id: true, name: true, image: true, slug: true, active: true } },
      order: {
        select: {
          id: true,
          createdAt: true,
          status: true,
          payment: { select: { status: true } },
        },
      },
    },
  },
  _count: { select: { files: true } },
} satisfies Prisma.CommunityPhotoSelect;

type ListedRow = Prisma.CommunityPhotoGetPayload<{ select: typeof LISTED }>;

const isVerified = (order: ListedRow['orderItem']['order']) =>
  order.status === 'delivered' && order.payment?.status === 'paid';

const present = ({ _count, orderItem, ...photo }: ListedRow) => {
  const { payment, ...order } = orderItem.order;
  void payment;
  return {
    ...photo,
    hasImage: _count.files > 0,
    product: orderItem.product,
    size: orderItem.size,
    quantity: orderItem.quantity,
    order,
    /** Falso quando o pedido deixou de estar pago e entregue: a foto não aparece na loja. */
    verified: isVerified(orderItem.order),
  };
};

const ORDER: Record<CommunityPhotoStatus, Prisma.CommunityPhotoOrderByWithRelationInput[]> = {
  // A mais antiga primeiro: quem enviou antes é respondida antes.
  PENDING: [{ createdAt: 'asc' }, { id: 'asc' }],
  APPROVED: [{ featured: 'desc' }, { position: 'asc' }, { id: 'asc' }],
  REJECTED: [{ moderatedAt: 'desc' }, { id: 'asc' }],
  REMOVED: [{ removedAt: 'desc' }, { id: 'asc' }],
};

const TARGET = {
  approve: { from: CommunityPhotoStatus.PENDING, to: CommunityPhotoStatus.APPROVED },
  reject: { from: CommunityPhotoStatus.PENDING, to: CommunityPhotoStatus.REJECTED },
  remove: { from: CommunityPhotoStatus.APPROVED, to: CommunityPhotoStatus.REMOVED },
} as const;

const AUDIT = {
  approve: 'community-approved',
  reject: 'community-rejected',
  remove: 'community-removed',
} as const;

const STALE = 'Esta foto mudou de situação enquanto você via a lista. Atualize a tela.';

@Injectable()
export class CommunityAdminService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(CommunityAdminService.name);
  private timer: NodeJS.Timeout | null = null;

  constructor(private readonly prisma: PrismaService) {}

  onModuleInit() {
    if (process.env.NODE_ENV === 'test') return;
    const sweep = () =>
      void this.discardClosedFiles().catch((error: unknown) =>
        this.logger.error(
          `Falha ao apagar fotos encerradas: ${error instanceof Error ? error.message : 'erro desconhecido'}`,
        ),
      );
    sweep();
    this.timer = setInterval(sweep, DAY_MS);
    this.timer.unref();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  /** Recusadas e retiradas pela loja perdem os arquivos depois do prazo; o registro fica. */
  async discardClosedFiles(now = new Date()) {
    const limit = new Date(now.getTime() - CLOSED_PHOTO_DAYS * DAY_MS);
    const { count } = await this.prisma.communityPhotoFile.deleteMany({
      where: {
        photo: {
          OR: [
            { status: CommunityPhotoStatus.REJECTED, moderatedAt: { lt: limit } },
            { status: CommunityPhotoStatus.REMOVED, removedAt: { lt: limit } },
          ],
        },
      },
    });
    return count;
  }

  async summary() {
    const [settings, groups, oldest, stored, size] = await Promise.all([
      this.prisma.communitySettings.findUnique({ where: { id: 1 } }),
      this.prisma.communityPhoto.groupBy({ by: ['status'], _count: { _all: true } }),
      this.prisma.communityPhoto.findFirst({
        where: { status: CommunityPhotoStatus.PENDING },
        orderBy: { createdAt: 'asc' },
        select: { createdAt: true },
      }),
      this.prisma.communityPhoto.count({ where: { files: { some: {} } } }),
      this.prisma.$queryRaw<{ total: number }[]>`
        SELECT COALESCE(SUM(OCTET_LENGTH("bytes")), 0)::float8 AS total FROM "CommunityPhotoFile"`,
    ]);
    const countOf = (status: CommunityPhotoStatus) =>
      groups.find((group) => group.status === status)?._count._all ?? 0;

    return {
      enabled: settings?.enabled ?? true,
      counts: {
        PENDING: countOf(CommunityPhotoStatus.PENDING),
        APPROVED: countOf(CommunityPhotoStatus.APPROVED),
        REJECTED: countOf(CommunityPhotoStatus.REJECTED),
        REMOVED: countOf(CommunityPhotoStatus.REMOVED),
      },
      oldestPendingAt: oldest?.createdAt ?? null,
      storage: { photos: stored, limit: MAX_STORED_PHOTOS, bytes: size[0]?.total ?? 0 },
    };
  }

  async list({ status, page = 1 }: ListPhotosDto) {
    const [total, rows] = await Promise.all([
      this.prisma.communityPhoto.count({ where: { status } }),
      this.prisma.communityPhoto.findMany({
        where: { status },
        orderBy: ORDER[status],
        skip: (page - 1) * PAGE_SIZE,
        take: PAGE_SIZE,
        select: LISTED,
      }),
    ]);
    return { items: rows.map(present), total, page, pages: Math.ceil(total / PAGE_SIZE) };
  }

  async moderate(id: string, { action, reason, note }: ModeratePhotoDto, actor: string) {
    const { from, to } = TARGET[action];
    return this.prisma.$transaction(async (tx) => {
      await this.lockGallery(tx);
      const photo = await this.lockPhoto(tx, id);
      // O segundo clique, ou o reenvio depois de uma queda, encontra o trabalho já feito.
      if (photo.status === to && !photo.consentRevokedAt) return present(photo);
      if (photo.status !== from) throw new ConflictException(STALE);
      if (action === 'approve' && !isVerified(photo.orderItem.order)) {
        throw new ConflictException(
          'O pedido desta foto não está mais como pago e entregue. Confira antes de aprovar.',
        );
      }

      const now = new Date();
      const moderation = { status: to, moderatedBy: actor, moderatedAt: now };
      const updated = await tx.communityPhoto.update({
        where: { id },
        data:
          action === 'approve'
            ? { ...moderation, publishedAt: now, position: await this.firstPosition(tx) }
            : {
                ...moderation,
                activeItemId: null,
                featured: false,
                moderationNote: note || null,
                ...(action === 'reject'
                  ? { rejectionReason: reason }
                  : { removedAt: now, removedBy: 'admin' }),
              },
        select: LISTED,
      });
      await this.audit(
        tx,
        actor,
        AUDIT[action],
        id,
        [reason, note].filter(Boolean).join(': ') || null,
      );
      return present(updated);
    });
  }

  async setFeatured(id: string, featured: boolean, actor: string) {
    return this.prisma.$transaction(async (tx) => {
      await this.lockGallery(tx);
      const photo = await this.lockPhoto(tx, id);
      if (photo.status !== CommunityPhotoStatus.APPROVED) throw new ConflictException(STALE);
      if (photo.featured === featured) return present(photo);
      const updated = await tx.communityPhoto.update({
        where: { id },
        data: { featured },
        select: LISTED,
      });
      await this.audit(
        tx,
        actor,
        featured ? 'community-featured' : 'community-unfeatured',
        id,
        null,
      );
      return present(updated);
    });
  }

  /** Muda a ordem dentro do próprio grupo: as destacadas ficam sempre antes das demais. */
  async move(id: string, { direction }: MovePhotoDto, actor: string) {
    return this.prisma.$transaction(async (tx) => {
      await this.lockGallery(tx);
      await this.lockPhoto(tx, id);
      const photo = await tx.communityPhoto.findUniqueOrThrow({
        where: { id },
        select: { status: true, featured: true, position: true },
      });
      if (photo.status !== CommunityPhotoStatus.APPROVED) throw new ConflictException(STALE);

      const before = direction !== 'down';
      const neighbor = await tx.communityPhoto.findFirst({
        where: {
          status: CommunityPhotoStatus.APPROVED,
          featured: photo.featured,
          position: before ? { lt: photo.position } : { gt: photo.position },
        },
        orderBy: { position: before ? 'desc' : 'asc' },
        select: { id: true, position: true },
      });
      // Já está na ponta: não há para onde ir.
      if (!neighbor) return { moved: false };

      if (direction === 'first') {
        await tx.communityPhoto.update({
          where: { id },
          data: { position: await this.firstPosition(tx) },
        });
      } else {
        await tx.communityPhoto.update({
          where: { id: neighbor.id },
          data: { position: photo.position },
        });
        await tx.communityPhoto.update({
          where: { id },
          data: { position: neighbor.position },
        });
      }
      await this.audit(tx, actor, 'community-reordered', id, direction);
      return { moved: true };
    });
  }

  async setEnabled(enabled: boolean, actor: string) {
    return this.prisma.$transaction(async (tx) => {
      await this.lockGallery(tx);
      const current = await tx.communitySettings.findUnique({ where: { id: 1 } });
      if ((current?.enabled ?? true) !== enabled) {
        await tx.communitySettings.upsert({
          where: { id: 1 },
          create: { id: 1, enabled },
          update: { enabled },
        });
        await this.audit(
          tx,
          actor,
          enabled ? 'community-enabled' : 'community-disabled',
          'community',
          null,
        );
      }
      return { enabled };
    });
  }

  /** As mudanças da galeria entram uma por vez, então duas fotos nunca ocupam a mesma posição. */
  private lockGallery(tx: Prisma.TransactionClient) {
    return tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended('community-gallery', 0))`;
  }

  /** Espera uma retirada em andamento pela cliente e só então lê a situação. */
  private async lockPhoto(tx: Prisma.TransactionClient, id: string) {
    await tx.$queryRaw`SELECT "id" FROM "CommunityPhoto" WHERE "id" = ${id} FOR UPDATE`;
    const photo = await tx.communityPhoto.findUnique({ where: { id }, select: LISTED });
    if (!photo) throw new NotFoundException('Foto não encontrada');
    return photo;
  }

  private async firstPosition(tx: Prisma.TransactionClient) {
    const { _min } = await tx.communityPhoto.aggregate({
      where: { status: CommunityPhotoStatus.APPROVED },
      _min: { position: true },
    });
    return (_min.position ?? 0) - 1;
  }

  private audit(
    tx: Prisma.TransactionClient,
    actor: string,
    action: string,
    targetId: string,
    details: string | null,
  ) {
    return tx.adminAuditLog.create({ data: { actor, action, targetId, details } });
  }
}
