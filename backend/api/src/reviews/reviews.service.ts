import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, ReviewStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ModerateReviewDto, SaveReviewDto } from './reviews.dto';

const PUBLIC_LIMIT = 50;
const MIN_NOTE = 10;

/** Compra verificada: pedido do próprio cliente, pago e entregue. */
export const verifiedOrder = (customerId: string) =>
  ({
    customerId,
    status: 'delivered',
    payment: { is: { status: 'paid' } },
  }) satisfies Prisma.OrderWhereInput;

/** Só o primeiro nome, e nunca algo que pareça contato ou documento. */
export function publicAuthor(name: string) {
  const first = name.trim().split(/\s+/)[0] ?? '';
  return !first || /[@\d]/.test(first) ? 'Cliente' : first.slice(0, 30);
}

@Injectable()
export class ReviewsService {
  constructor(private readonly prisma: PrismaService) {}

  async listForProduct(productId: string) {
    const where = { productId, status: ReviewStatus.VISIBLE };
    const [groups, reviews] = await Promise.all([
      this.prisma.review.groupBy({ by: ['rating'], where, _count: { _all: true } }),
      this.prisma.review.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: PUBLIC_LIMIT,
        select: {
          id: true,
          rating: true,
          comment: true,
          createdAt: true,
          customer: { select: { name: true } },
        },
      }),
    ]);

    const distribution = [1, 2, 3, 4, 5].map(
      (rating) => groups.find((group) => group.rating === rating)?._count._all ?? 0,
    );
    const count = distribution.reduce((sum, value) => sum + value, 0);
    const total = distribution.reduce((sum, value, index) => sum + value * (index + 1), 0);

    return {
      count,
      average: count ? Math.round((total / count) * 10) / 10 : null,
      distribution,
      items: reviews.map(({ customer, ...review }) => ({
        ...review,
        author: publicAuthor(customer.name),
        verified: true,
      })),
    };
  }

  /** Produtos que o cliente pode avaliar, com a avaliação dele quando existir. */
  async listForCustomer(customerId: string) {
    const [items, reviews] = await Promise.all([
      this.prisma.orderItem.findMany({
        where: { order: verifiedOrder(customerId) },
        orderBy: { order: { createdAt: 'desc' } },
        select: {
          productId: true,
          product: { select: { name: true, slug: true, image: true } },
        },
      }),
      this.prisma.review.findMany({
        where: { customerId },
        select: {
          productId: true,
          rating: true,
          comment: true,
          status: true,
          updatedAt: true,
        },
      }),
    ]);

    const mine = new Map(reviews.map((review) => [review.productId, review]));
    const products = new Map(items.map((item) => [item.productId, item.product]));
    return [...products].map(([productId, product]) => {
      const review = mine.get(productId);
      return {
        productId,
        ...product,
        review: review
          ? {
              rating: review.rating,
              comment: review.comment,
              hidden: review.status === ReviewStatus.HIDDEN,
              updatedAt: review.updatedAt,
            }
          : null,
      };
    });
  }

  /** Cria ou edita a única avaliação do cliente para o produto. */
  async save(customerId: string, productId: string, data: SaveReviewDto) {
    const purchase = await this.prisma.orderItem.findFirst({
      where: { productId, order: verifiedOrder(customerId) },
      orderBy: { order: { createdAt: 'desc' } },
      select: { orderId: true },
    });
    if (!purchase) {
      throw new ForbiddenException(
        'A avaliação é liberada depois que o produto é pago e entregue.',
      );
    }

    const content = { rating: data.rating, comment: data.comment || null };
    // A edição não muda a situação de moderação: conteúdo oculto continua oculto.
    const review = await this.prisma.review.upsert({
      where: { customerId_productId: { customerId, productId } },
      create: { customerId, productId, orderId: purchase.orderId, ...content },
      update: content,
      select: { rating: true, comment: true, status: true, updatedAt: true },
    });
    return {
      rating: review.rating,
      comment: review.comment,
      hidden: review.status === ReviewStatus.HIDDEN,
      updatedAt: review.updatedAt,
    };
  }

  listForModeration() {
    return this.prisma.review.findMany({
      orderBy: { updatedAt: 'desc' },
      take: 500,
      select: {
        id: true,
        rating: true,
        comment: true,
        status: true,
        moderationReason: true,
        moderationNote: true,
        moderatedAt: true,
        createdAt: true,
        updatedAt: true,
        orderId: true,
        product: { select: { id: true, name: true, slug: true } },
        customer: { select: { name: true, surname: true } },
      },
    });
  }

  async moderate(id: string, data: ModerateReviewDto, actor: string) {
    if (data.note.length < MIN_NOTE) {
      throw new BadRequestException(
        `Escreva uma justificativa com pelo menos ${MIN_NOTE} caracteres.`,
      );
    }
    const hide = data.action === 'hide';

    return this.prisma.$transaction(async (tx) => {
      const changed = await tx.review.updateMany({
        where: { id },
        data: {
          status: hide ? ReviewStatus.HIDDEN : ReviewStatus.VISIBLE,
          moderationReason: hide ? data.reason : null,
          moderationNote: data.note,
          moderatedAt: new Date(),
        },
      });
      if (changed.count !== 1) throw new NotFoundException('Avaliação não encontrada');
      await tx.adminAuditLog.create({
        data: {
          actor,
          action: hide ? 'review-hidden' : 'review-restored',
          targetId: id,
          details: hide ? `${data.reason}: ${data.note}` : data.note,
        },
      });
      return { ok: true };
    });
  }
}
