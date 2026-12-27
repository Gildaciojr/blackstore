import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { SetCollectionProductsDto, SetProductCollectionsDto } from './dto/set-collections.dto';

const WITH_PRODUCTS = {
  products: { select: { productId: true }, orderBy: { productId: 'asc' } },
} satisfies Prisma.CollectionInclude;

type CollectionRow = Prisma.CollectionGetPayload<{ include: typeof WITH_PRODUCTS }>;

/** Coleção como o painel a lê: a versão acompanha a seleção para conferir ao salvar. */
const present = ({ id, name, slug, version, products }: CollectionRow) => ({
  id,
  name,
  slug,
  version,
  productIds: products.map(({ productId }) => productId),
});

const difference = (from: string[], without: string[]) => {
  const excluded = new Set(without);
  return from.filter((id) => !excluded.has(id));
};

@Injectable()
export class CollectionsService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll() {
    return this.read(this.prisma);
  }

  private async read(client: PrismaService | Prisma.TransactionClient) {
    const rows = await client.collection.findMany({
      orderBy: { position: 'asc' },
      include: WITH_PRODUCTS,
    });
    return rows.map(present);
  }

  /** Grava a seleção inteira ou nada. */
  async setProducts(id: string, dto: SetCollectionProductsDto, actor: string) {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "Collection" WHERE "id" = ${id} FOR UPDATE`);
      const row = await tx.collection.findUnique({ where: { id }, include: WITH_PRODUCTS });
      if (!row) throw new NotFoundException('Coleção não encontrada');

      const current = present(row);
      const added = difference(dto.productIds, current.productIds);
      const removed = difference(current.productIds, dto.productIds);
      // Repetir um envio já gravado não é conflito nem alteração.
      if (added.length === 0 && removed.length === 0) return current;
      if (dto.version !== current.version) {
        throw new ConflictException(
          'Esta coleção foi alterada depois que você a abriu. Atualize a seleção antes de salvar.',
        );
      }

      await this.requireProducts(tx, added);
      if (removed.length > 0) {
        await tx.collectionProduct.deleteMany({
          where: { collectionId: id, productId: { in: removed } },
        });
      }
      await tx.collectionProduct.createMany({
        data: added.map((productId) => ({ collectionId: id, productId })),
      });
      await this.register(tx, id, actor, { added: added.length, removed: removed.length });

      return present(
        await tx.collection.findUniqueOrThrow({ where: { id }, include: WITH_PRODUCTS }),
      );
    });
  }

  /** Coleções de um produto, sem tocar em nenhum outro campo dele. */
  async setProductCollections(productId: string, dto: SetProductCollectionsDto, actor: string) {
    return this.prisma.$transaction(async (tx) => {
      // Mesma trava da central, sempre na mesma ordem: as duas telas não se atropelam.
      await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "Collection" ORDER BY "id" FOR UPDATE`);
      const product = await tx.product.findUnique({
        where: { id: productId },
        select: { id: true },
      });
      if (!product) throw new NotFoundException('Produto não encontrado');

      const collections = await this.read(tx);
      const known = collections.map(({ id }) => id);
      if (difference(dto.collectionIds, known).length > 0) {
        throw new BadRequestException('Uma das coleções escolhidas não existe');
      }

      const current = collections
        .filter((collection) => collection.productIds.includes(productId))
        .map(({ id }) => id);
      const added = difference(dto.collectionIds, current);
      const removed = difference(current, dto.collectionIds);
      if (added.length === 0 && removed.length === 0) return collections;
      if (
        difference(current, dto.expectedCollectionIds).length > 0 ||
        difference(dto.expectedCollectionIds, current).length > 0
      ) {
        throw new ConflictException(
          'As coleções deste produto mudaram depois que você o abriu. Abra os dados atuais antes de salvar.',
        );
      }

      await this.requireProducts(tx, [productId]);
      if (removed.length > 0) {
        await tx.collectionProduct.deleteMany({
          where: { productId, collectionId: { in: removed } },
        });
      }
      await tx.collectionProduct.createMany({
        data: added.map((collectionId) => ({ collectionId, productId })),
      });
      for (const id of added) await this.register(tx, id, actor, { added: 1, removed: 0 });
      for (const id of removed) await this.register(tx, id, actor, { added: 0, removed: 1 });

      return this.read(tx);
    });
  }

  /** Impede a exclusão dos produtos até o fim da gravação; não bloqueia vendas. */
  private async requireProducts(tx: Prisma.TransactionClient, ids: string[]) {
    if (ids.length === 0) return;
    const found = await tx.$queryRaw<{ id: string }[]>(
      Prisma.sql`SELECT "id" FROM "Product"
        WHERE "id" IN (${Prisma.join(ids)})
        ORDER BY "id"
        FOR KEY SHARE`,
    );
    if (found.length !== ids.length) {
      throw new BadRequestException(
        'Um dos produtos escolhidos não existe mais. Atualize a seleção e salve de novo.',
      );
    }
  }

  private async register(
    tx: Prisma.TransactionClient,
    collectionId: string,
    actor: string,
    { added, removed }: { added: number; removed: number },
  ) {
    await tx.collection.update({
      where: { id: collectionId },
      data: { version: { increment: 1 } },
    });
    await tx.adminAuditLog.create({
      data: {
        actor,
        action: 'collection-updated',
        targetId: collectionId,
        details: `+${added} -${removed}`,
      },
    });
  }
}
