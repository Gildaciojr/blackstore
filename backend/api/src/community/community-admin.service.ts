import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { CommunityPhotoOrigin, CommunityPhotoStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { GALLERY_ORDER, PUBLIC_PHOTO } from './community.gallery';
import {
  ADMIN_CONSENT,
  CLOSED_PHOTO_DAYS,
  MAX_STORED_PHOTOS,
  PUBLIC_LIMIT,
} from './community.rules';
import { reserveStorage, revokePhoto, storedPhoto } from './community.storage';
import type {
  EditPhotoDto,
  ListPhotosDto,
  ModeratePhotoDto,
  MovePhotoDto,
  PublishPhotoDto,
} from './dto/community.dto';
import { PhotoProcessor } from './photo-processing';

const PAGE_SIZE = 24;
const DAY_MS = 24 * 60 * 60 * 1000;

const PRODUCT = {
  select: { id: true, name: true, image: true, slug: true, active: true },
} as const;

const LISTED = {
  id: true,
  origin: true,
  status: true,
  publicName: true,
  instagram: true,
  consentVersion: true,
  consentAt: true,
  consentRevokedAt: true,
  adminConsentVersion: true,
  adminConsentAt: true,
  adminConsentBy: true,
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
      product: PRODUCT,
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
  product: PRODUCT,
  _count: { select: { files: true } },
} satisfies Prisma.CommunityPhotoSelect;

const ON_HOME = {
  id: true,
  featured: true,
  publicName: true,
  customer: { select: { name: true, surname: true } },
} satisfies Prisma.CommunityPhotoSelect;

type HomeRow = Prisma.CommunityPhotoGetPayload<{ select: typeof ON_HOME }>;

type ListedRow = Prisma.CommunityPhotoGetPayload<{ select: typeof LISTED }>;

/** Compra paga e entregue. Foto adicionada pela administração nunca é compra verificada. */
const isVerified = ({ orderItem }: Pick<ListedRow, 'orderItem'>) =>
  orderItem?.order.status === 'delivered' && orderItem.order.payment?.status === 'paid';

const present = ({ _count, orderItem, product, ...photo }: ListedRow) => {
  const order = orderItem && {
    id: orderItem.order.id,
    createdAt: orderItem.order.createdAt,
    status: orderItem.order.status,
  };
  return {
    ...photo,
    hasImage: _count.files > 0,
    product: orderItem?.product ?? product,
    size: orderItem?.size ?? null,
    quantity: orderItem?.quantity ?? null,
    order,
    /** Na foto de cliente, falso quando o pedido deixou de valer: ela não aparece na loja. */
    verified: isVerified({ orderItem }),
  };
};

const ORDER: Record<CommunityPhotoStatus, Prisma.CommunityPhotoOrderByWithRelationInput[]> = {
  // A mais antiga primeiro: quem enviou antes é respondida antes.
  PENDING: [{ createdAt: 'asc' }, { id: 'asc' }],
  APPROVED: GALLERY_ORDER,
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

const REVOKED =
  'A autorização desta foto foi retirada. Ela não pode ser editada nem voltar para a loja.';
const OLD_TEXT =
  'O texto da confirmação foi atualizado. Recarregue a página e leia antes de salvar.';

const HOME_CHANGED =
  'As fotos visíveis na Home mudaram enquanto você decidia. Confira a tela e tente de novo.';

const STALE = 'Esta foto mudou de situação enquanto você via a lista. Atualize a tela.';

/** A última da seleção cheia: é a que deixa a Home quando outra entra. */
const leavingOf = (home: HomeRow[]) => {
  if (home.length < PUBLIC_LIMIT) return null;
  const { id, publicName, customer } = home[home.length - 1];
  return { id, name: customer ? `${customer.name} ${customer.surname}`.trim() : publicName };
};

@Injectable()
export class CommunityAdminService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(CommunityAdminService.name);
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly processor: PhotoProcessor,
  ) {}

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
    const [settings, groups, oldest, stored, size, home] = await Promise.all([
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
      this.homeSelection(this.prisma),
    ]);
    const countOf = (status: CommunityPhotoStatus) =>
      groups.find((group) => group.status === status)?._count._all ?? 0;

    return {
      enabled: settings?.enabled ?? true,
      consent: ADMIN_CONSENT,
      counts: {
        PENDING: countOf(CommunityPhotoStatus.PENDING),
        APPROVED: countOf(CommunityPhotoStatus.APPROVED),
        REJECTED: countOf(CommunityPhotoStatus.REJECTED),
        REMOVED: countOf(CommunityPhotoStatus.REMOVED),
      },
      oldestPendingAt: oldest?.createdAt ?? null,
      /** O que a Home mostra agora e quem sai quando outra foto entra na seleção. */
      home: {
        limit: PUBLIC_LIMIT,
        featured: home.filter(({ featured }) => featured).length,
        last: leavingOf(home),
      },
      storage: { photos: stored, limit: MAX_STORED_PHOTOS, bytes: size[0]?.total ?? 0 },
    };
  }

  async list({ status, page = 1 }: ListPhotosDto) {
    const [total, rows, home] = await Promise.all([
      this.prisma.communityPhoto.count({ where: { status } }),
      this.prisma.communityPhoto.findMany({
        where: { status },
        orderBy: ORDER[status],
        skip: (page - 1) * PAGE_SIZE,
        take: PAGE_SIZE,
        select: LISTED,
      }),
      status === CommunityPhotoStatus.APPROVED ? this.homeSelection(this.prisma) : [],
    ]);
    const shown = new Set(home.map(({ id }) => id));
    const items = rows.map((row) => ({ ...present(row), onHome: shown.has(row.id) }));
    return { items, total, page, pages: Math.ceil(total / PAGE_SIZE) };
  }

  async moderate(id: string, { action, reason, note }: ModeratePhotoDto, actor: string) {
    const { from, to } = TARGET[action];
    return this.prisma.$transaction(async (tx) => {
      await this.lockGallery(tx);
      const photo = await this.lockPhoto(tx, id);
      // O segundo clique, ou o reenvio depois de uma queda, encontra o trabalho já feito.
      if (photo.status === to && !photo.consentRevokedAt) return present(photo);
      if (photo.status !== from) throw new ConflictException(STALE);
      if (action === 'approve' && !isVerified(photo)) {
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

  /** Foto da administração: entra publicada, no começo do grupo dela, sem segunda aprovação. */
  async publish(dto: PublishPhotoDto, input: Buffer, actor: string) {
    if (dto.consentVersion !== ADMIN_CONSENT.version) throw new ConflictException(OLD_TEXT);
    // A resposta de um envio anterior pode ter se perdido no caminho.
    const repeated = await this.findPublished(this.prisma, dto);
    if (repeated) return repeated;
    await this.requireProduct(this.prisma, dto.productId);

    const photo = await this.processor.process(input);

    return this.prisma.$transaction(async (tx) => {
      await this.lockGallery(tx);
      const saved = await this.findPublished(tx, dto);
      if (saved) return saved;
      await this.requireProduct(tx, dto.productId);
      await reserveStorage(tx, 'O espaço de fotos da Comunidade está cheio.');

      const now = new Date();
      const created = await tx.communityPhoto.create({
        data: {
          origin: CommunityPhotoOrigin.ADMIN,
          submissionKey: dto.submissionKey,
          status: CommunityPhotoStatus.APPROVED,
          publicName: dto.name ?? null,
          instagram: dto.instagram ?? null,
          productId: dto.productId ?? null,
          featured: dto.featured === 'true',
          position: await this.firstPosition(tx),
          adminConsentVersion: ADMIN_CONSENT.version,
          adminConsentAt: now,
          adminConsentBy: actor,
          moderatedBy: actor,
          moderatedAt: now,
          publishedAt: now,
          ...storedPhoto(photo),
        },
        select: LISTED,
      });
      await this.audit(
        tx,
        actor,
        'community-added',
        created.id,
        `confirmação ${ADMIN_CONSENT.version}`,
      );
      return this.withHome(tx, created);
    });
  }

  /** O mesmo envio devolve a foto já gravada, desde que os dados também sejam os mesmos. */
  private async findPublished(
    client: PrismaService | Prisma.TransactionClient,
    dto: PublishPhotoDto,
  ) {
    const found = await client.communityPhoto.findFirst({
      where: { origin: CommunityPhotoOrigin.ADMIN, submissionKey: dto.submissionKey },
      select: LISTED,
    });
    if (!found) return null;
    if (
      found.status !== CommunityPhotoStatus.APPROVED ||
      found.publicName !== (dto.name ?? null) ||
      found.instagram !== (dto.instagram ?? null) ||
      (found.product?.id ?? null) !== (dto.productId ?? null)
    ) {
      throw new ConflictException(
        'Esta foto já foi publicada. Feche esta janela e edite os dados pela lista de publicadas.',
      );
    }
    return this.withHome(client, found);
  }

  private async requireProduct(
    client: PrismaService | Prisma.TransactionClient,
    productId: string | null | undefined,
  ) {
    if (!productId) return;
    const product = await client.product.findUnique({
      where: { id: productId },
      select: { id: true },
    });
    if (!product) throw new BadRequestException('O produto escolhido não existe mais.');
  }

  /** Muda só os dados exibidos. Nunca altera a situação nem devolve uma foto à loja. */
  async edit(id: string, dto: EditPhotoDto, actor: string) {
    return this.prisma.$transaction(async (tx) => {
      const photo = await this.lockPhoto(tx, id);
      if (photo.consentRevokedAt) throw new ConflictException(REVOKED);
      if (photo.status !== CommunityPhotoStatus.APPROVED) throw new ConflictException(STALE);

      const nameChanged = dto.name !== undefined && dto.name !== photo.publicName;
      const instagramChanged = dto.instagram !== undefined && dto.instagram !== photo.instagram;
      const linked = (photo.orderItem?.product ?? photo.product)?.id ?? null;
      const productChanged = dto.productId !== undefined && dto.productId !== linked;
      if (productChanged && photo.origin === CommunityPhotoOrigin.CUSTOMER) {
        throw new BadRequestException('O produto desta foto é o da compra e não pode ser trocado.');
      }
      const changed = [
        nameChanged && 'nome',
        instagramChanged && 'Instagram',
        productChanged && 'produto',
      ].filter(Boolean);
      if (changed.length === 0) return present(photo);

      // Apagar um dado não depende de ninguém; mostrar um novo depende da pessoa fotografada.
      const exposes = (nameChanged && dto.name) || (instagramChanged && dto.instagram);
      if (exposes && !dto.consentVersion) {
        throw new BadRequestException(
          'Confirme que a pessoa autorizou mostrar o novo nome ou Instagram.',
        );
      }
      if (exposes && dto.consentVersion !== ADMIN_CONSENT.version) {
        throw new ConflictException(OLD_TEXT);
      }
      await this.requireProduct(tx, productChanged ? dto.productId : null);

      const updated = await tx.communityPhoto.update({
        where: { id },
        data: {
          ...(nameChanged && { publicName: dto.name }),
          ...(instagramChanged && { instagram: dto.instagram }),
          ...(productChanged && { productId: dto.productId }),
          ...(exposes && {
            adminConsentVersion: ADMIN_CONSENT.version,
            adminConsentAt: new Date(),
            adminConsentBy: actor,
          }),
        },
        select: LISTED,
      });
      // O registro diz o que mudou, sem guardar cópia do nome ou do Instagram.
      await this.audit(
        tx,
        actor,
        'community-edited',
        id,
        changed.join(', ') + (exposes ? `; confirmação ${ADMIN_CONSENT.version}` : ''),
      );
      return present(updated);
    });
  }

  /** Pedido de retirada recebido fora do site: mesmo efeito da retirada feita pela cliente. */
  async revoke(id: string, actor: string) {
    return this.prisma.$transaction(async (tx) => {
      const photo = await this.lockPhoto(tx, id);
      if (photo.consentRevokedAt) return present(photo);
      await revokePhoto(tx, photo, 'admin');
      await this.audit(tx, actor, 'community-consent-revoked', id, null);
      return present(await tx.communityPhoto.findUniqueOrThrow({ where: { id }, select: LISTED }));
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

  /**
   * Põe uma foto publicada entre as visíveis na Home. Só destaca se as destacadas já ocuparem
   * todas as posições; nenhuma outra foto é alterada. `leaving` é a foto que o painel avisou
   * que sairia: se já for outra, nada muda e o administrador decide de novo.
   */
  async show(id: string, leaving: string | null, actor: string) {
    return this.prisma.$transaction(async (tx) => {
      await this.lockGallery(tx);
      const photo = await this.lockPhoto(tx, id);
      if (photo.status !== CommunityPhotoStatus.APPROVED) throw new ConflictException(STALE);
      if (photo.origin === CommunityPhotoOrigin.CUSTOMER && !isVerified(photo)) {
        throw new ConflictException('O pedido desta foto não está mais como pago e entregue.');
      }
      const home = await this.homeSelection(tx);
      if (home.some((row) => row.id === id)) return { ...present(photo), onHome: true };
      if ((leavingOf(home)?.id ?? null) !== leaving) throw new ConflictException(HOME_CHANGED);

      const full = home.filter(({ featured }) => featured).length >= PUBLIC_LIMIT;
      const updated = await tx.communityPhoto.update({
        where: { id },
        data: { position: await this.firstPosition(tx), ...(full && { featured: true }) },
        select: LISTED,
      });
      await this.audit(tx, actor, 'community-shown', id, leaving && `saiu da Home: ${leaving}`);
      return this.withHome(tx, updated);
    });
  }

  /** As mesmas fotos, na mesma ordem, que a loja recebe. */
  private homeSelection(client: PrismaService | Prisma.TransactionClient) {
    return client.communityPhoto.findMany({
      where: PUBLIC_PHOTO,
      orderBy: GALLERY_ORDER,
      take: PUBLIC_LIMIT,
      select: ON_HOME,
    });
  }

  private async withHome(client: PrismaService | Prisma.TransactionClient, photo: ListedRow) {
    const home = await this.homeSelection(client);
    return { ...present(photo), onHome: home.some(({ id }) => id === photo.id) };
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
