import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { lockOrder } from '../payment/payment-attempts';
import { pendingQuantity, preparationStatus, SUPPLY_STATUSES } from './commerce';

/** Somente pedidos pagos entram na lista de compras e na separação. */
const PAID_WITH_PENDING: Prisma.OrderItemWhereInput = {
  allocatedQuantity: { not: null },
  order: {
    reservationStatus: 'COMMITTED',
    status: { in: ['paid', 'processing'] },
    payment: { is: { status: 'paid' } },
  },
};

@Injectable()
export class SupplyService {
  constructor(private readonly prisma: PrismaService) {}

  async pending() {
    const items = await this.prisma.orderItem.findMany({
      where: PAID_WITH_PENDING,
      include: {
        product: { select: { id: true, name: true, image: true, category: true } },
        supplyEvents: { orderBy: { createdAt: 'asc' } },
        order: {
          select: {
            id: true,
            createdAt: true,
            channel: true,
            paidAt: true,
            preparationMaxDays: true,
            customer: { select: { id: true, name: true, surname: true, phone: true } },
          },
        },
      },
      orderBy: { order: { createdAt: 'asc' } },
    });
    return items
      .map((item) => {
        const pending = pendingQuantity(item);
        return { ...item, pending, ...preparationStatus(item.order, pending) };
      })
      .filter((item) => item.pending > 0);
  }

  /**
   * Separa do estoque físico o que estiver livre para pedidos pagos, do mais antigo ao
   * mais novo. Repetir a ação não separa duas vezes: só o que ainda falta é considerado.
   */
  async allocate(actor: string, orderId?: string) {
    const waiting = (await this.pending()).filter((item) => !orderId || item.order.id === orderId);
    let allocated = 0;
    for (const candidate of waiting) {
      allocated += await this.allocateItem(candidate.id, candidate.orderId, actor);
    }
    return { allocated };
  }

  private allocateItem(itemId: string, orderId: string, actor: string) {
    return this.prisma.$transaction(async (tx) => {
      await lockOrder(tx, orderId);
      const target = await tx.orderItem.findUnique({
        where: { id: itemId },
        select: { productId: true },
      });
      if (!target) return 0;
      // Mesma trava do checkout e da edição de estoque.
      await tx.$queryRaw(
        Prisma.sql`SELECT "id" FROM "Product" WHERE "id" = ${target.productId} FOR UPDATE`,
      );
      // Pagamento, situação do pedido e pendência são relidos já com as travas.
      const item = await tx.orderItem.findFirst({ where: { id: itemId, ...PAID_WITH_PENDING } });
      if (!item) return 0;

      let source: { stock: number; reservedStock: number } | null;
      if (item.variantId) {
        source = await tx.productVariant.findUnique({ where: { id: item.variantId } });
      } else {
        // Tamanho único. Um item sem tamanho em produto que ganhou grade não é adivinhado.
        const product = await tx.product.findUnique({
          where: { id: item.productId },
          include: { variants: { select: { id: true } } },
        });
        source = product && product.variants.length === 0 ? product : null;
      }
      if (!source) return 0;
      const quantity = Math.min(pendingQuantity(item), source.stock - source.reservedStock);
      if (quantity <= 0) return 0;

      if (item.variantId) {
        await tx.productVariant.update({
          where: { id: item.variantId },
          data: { stock: { decrement: quantity } },
        });
      }
      await tx.product.update({
        where: { id: item.productId },
        data: { stock: { decrement: quantity } },
      });
      const done = (item.allocatedQuantity ?? item.quantity) + quantity;
      await tx.orderItem.update({
        where: { id: item.id },
        data: {
          allocatedQuantity: done,
          ...(done >= item.quantity ? { supplyStatus: null } : {}),
        },
      });
      await tx.supplyEvent.create({
        data: { orderItemId: item.id, status: 'ALLOCATED', quantity, actor },
      });
      return quantity;
    });
  }

  async setStatus(
    itemId: string,
    status: (typeof SUPPLY_STATUSES)[number],
    note: string | undefined,
    actor: string,
  ) {
    const text = note?.trim() || null;
    if (status === 'RESOLVED' && !text) {
      throw new BadRequestException('Descreva como a pendência foi resolvida com o cliente.');
    }
    const found = await this.prisma.orderItem.findUnique({
      where: { id: itemId },
      select: { orderId: true },
    });
    if (!found) throw new NotFoundException('Item pago não encontrado.');

    // Só organiza o trabalho interno: produto, preço e quantidades não mudam.
    await this.prisma.$transaction(async (tx) => {
      await lockOrder(tx, found.orderId);
      const item = await tx.orderItem.findFirst({ where: { id: itemId, ...PAID_WITH_PENDING } });
      if (!item) throw new NotFoundException('Item pago não encontrado.');
      const pending = pendingQuantity(item);
      if (status === 'RESOLVED' && pending > 0) {
        throw new ConflictException(
          `Ainda faltam ${pending} peça(s) para separar. A pendência só é resolvida depois da separação.`,
        );
      }
      if (status !== 'RESOLVED' && pending === 0) {
        throw new ConflictException('Este item já está separado.');
      }
      await tx.orderItem.update({ where: { id: itemId }, data: { supplyStatus: status } });
      await tx.supplyEvent.create({
        data: { orderItemId: itemId, status, note: text, actor },
      });
    });
    return { ok: true };
  }
}
