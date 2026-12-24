import { ConflictException, Injectable } from '@nestjs/common';
import { Prisma, ReservationStatus, type Payment } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import type { PagbankPaymentStatus } from '../payment/providers/pagbank.provider';
import { retryReservationMs } from './reservation.config';
import { MANUAL_RELEASE_LOG, manualReleaseBlocker } from '../payment/manual-release';
import {
  flagAttempt,
  latestAttempt,
  lockOrder,
  UNCERTAIN_REASONS,
} from '../payment/payment-attempts';

type ProviderPaymentData = Pick<
  Prisma.PaymentUncheckedUpdateInput,
  'providerRef' | 'providerId' | 'qrCode' | 'qrCodeText' | 'cardLast4' | 'cardBrand'
>;

@Injectable()
export class OrderLifecycleService {
  constructor(private readonly prisma: PrismaService) {}

  private async refreshVariantProductInventory(tx: Prisma.TransactionClient, productIds: string[]) {
    for (const productId of new Set(productIds)) {
      const aggregate = await tx.productVariant.aggregate({
        where: { productId },
        _sum: {
          stock: true,
          reservedStock: true,
        },
      });

      await tx.product.update({
        where: { id: productId },
        data: {
          stock: aggregate._sum.stock ?? 0,
          reservedStock: aggregate._sum.reservedStock ?? 0,
        },
      });
    }
  }

  /**
   * Itens com a quantidade efetivamente reservada. Pedidos anteriores à venda sob
   * encomenda não têm o campo: a quantidade inteira foi reservada.
   */
  private async reservedItems(tx: Prisma.TransactionClient, orderId: string) {
    const items = await tx.orderItem.findMany({
      where: { orderId },
    });
    return items
      .map((item) => ({ ...item, quantity: item.allocatedQuantity ?? item.quantity }))
      .filter((item) => item.quantity > 0);
  }

  private async commitReservedStock(tx: Prisma.TransactionClient, orderId: string) {
    const items = await this.reservedItems(tx, orderId);

    const variantProductIds = [
      ...new Set(items.filter((item) => item.variantId).map((item) => item.productId)),
    ].sort();

    /*
     * Serializa atualizações de produtos com variantes para que o agregado
     * Product.stock / Product.reservedStock permaneça consistente.
     */
    if (variantProductIds.length) {
      await tx.$queryRaw(
        Prisma.sql`SELECT "id"
          FROM "Product"
          WHERE "id" IN (${Prisma.join(variantProductIds)})
          ORDER BY "id"
          FOR UPDATE`,
      );
    }

    for (const item of items) {
      if (item.variantId) {
        /*
         * O pagamento foi confirmado.
         *
         * Agora ocorre a baixa física:
         * stock -= quantity
         *
         * E a reserva correspondente é consumida:
         * reservedStock -= quantity
         */
        const committed = await tx.productVariant.updateMany({
          where: {
            id: item.variantId,
            productId: item.productId,
            stock: {
              gte: item.quantity,
            },
            reservedStock: {
              gte: item.quantity,
            },
          },
          data: {
            stock: {
              decrement: item.quantity,
            },
            reservedStock: {
              decrement: item.quantity,
            },
          },
        });

        if (committed.count !== 1) {
          throw new ConflictException(
            `Reserva de estoque inconsistente para a variante ${item.variantId}`,
          );
        }
      } else {
        const committed = await tx.product.updateMany({
          where: {
            id: item.productId,
            stock: {
              gte: item.quantity,
            },
            reservedStock: {
              gte: item.quantity,
            },
          },
          data: {
            stock: {
              decrement: item.quantity,
            },
            reservedStock: {
              decrement: item.quantity,
            },
          },
        });

        if (committed.count !== 1) {
          throw new ConflictException(
            `Reserva de estoque inconsistente para o produto ${item.productId}`,
          );
        }
      }
    }

    await this.refreshVariantProductInventory(tx, variantProductIds);
  }

  private async releaseReservedStock(tx: Prisma.TransactionClient, orderId: string) {
    const items = await this.reservedItems(tx, orderId);

    const variantProductIds = [
      ...new Set(items.filter((item) => item.variantId).map((item) => item.productId)),
    ].sort();

    /*
     * Em falha/cancelamento não existe devolução de estoque físico,
     * pois o checkout nunca o diminuiu.
     *
     * Apenas liberamos reservedStock.
     */
    if (variantProductIds.length) {
      await tx.$queryRaw(
        Prisma.sql`SELECT "id"
          FROM "Product"
          WHERE "id" IN (${Prisma.join(variantProductIds)})
          ORDER BY "id"
          FOR UPDATE`,
      );
    }

    for (const item of items) {
      if (item.variantId) {
        const released = await tx.productVariant.updateMany({
          where: {
            id: item.variantId,
            productId: item.productId,
            reservedStock: {
              gte: item.quantity,
            },
          },
          data: {
            reservedStock: {
              decrement: item.quantity,
            },
          },
        });

        if (released.count !== 1) {
          throw new ConflictException(
            `Reserva de estoque inconsistente para a variante ${item.variantId}`,
          );
        }
      } else {
        const released = await tx.product.updateMany({
          where: {
            id: item.productId,
            reservedStock: {
              gte: item.quantity,
            },
          },
          data: {
            reservedStock: {
              decrement: item.quantity,
            },
          },
        });

        if (released.count !== 1) {
          throw new ConflictException(
            `Reserva de estoque inconsistente para o produto ${item.productId}`,
          );
        }
      }
    }

    await this.refreshVariantProductInventory(tx, variantProductIds);
  }

  async applyPaymentStatus(
    paymentId: string,
    incomingStatus: PagbankPaymentStatus,
    providerData: ProviderPaymentData = {},
    reservationExpiresAt?: Date | null,
    attemptId?: string,
  ): Promise<Payment> {
    return this.prisma.$transaction(async (tx) => {
      const target = await tx.payment.findUnique({ where: { id: paymentId } });
      if (target) await lockOrder(tx, target.orderId);

      const payment = await tx.payment.findUnique({
        where: { id: paymentId },
        include: { order: true },
      });

      if (!payment) {
        throw new ConflictException('Payment disappeared during lifecycle update');
      }

      const latest = await latestAttempt(tx, paymentId);

      /*
       * Um evento de uma tentativa anterior nunca altera a tentativa atual.
       * O que ele informa fica registrado na própria tentativa de origem.
       */
      if (attemptId && latest && latest.id !== attemptId) {
        if (incomingStatus === 'paid') {
          await tx.paymentAttempt.update({ where: { id: attemptId }, data: { status: 'paid' } });
          await flagAttempt(tx, attemptId, 'paid_on_previous_attempt');
        }
        return payment;
      }

      const mirrorAttempt = async (status: string, expiresAt?: Date | null) => {
        if (!latest) return;
        const settled =
          status !== 'pending' && UNCERTAIN_REASONS.includes(latest.reviewReason ?? '');
        await tx.paymentAttempt.update({
          where: { id: latest.id },
          data: {
            status,
            providerRef: providerData.providerRef,
            providerId: providerData.providerId,
            qrCode: providerData.qrCode,
            qrCodeText: providerData.qrCodeText,
            ...(expiresAt ? { expiresAt } : {}),
            ...(settled ? { reviewReason: null, reviewAt: null } : {}),
          },
        });
      };

      if (incomingStatus === 'pending') {
        if (payment.status === 'paid' || payment.status === 'failed') {
          return payment;
        }

        if (reservationExpiresAt) {
          await tx.order.update({
            where: { id: payment.orderId },
            data: { reservationExpiresAt },
          });
        }

        await mirrorAttempt('pending', reservationExpiresAt);

        return tx.payment.update({
          where: { id: payment.id },
          data: {
            ...providerData,
            status: 'pending',
          },
        });
      }

      /*
       * Falha definitiva de uma tentativa: o pedido e a reserva são preservados
       * para uma nova tentativa. A liberação acontece somente na expiração.
       */
      if (incomingStatus === 'failed') {
        if (payment.status === 'paid' || payment.order.reservationStatus === 'COMMITTED') {
          return payment;
        }

        if (payment.status !== 'failed' && payment.order.reservationStatus === 'RESERVED') {
          await tx.order.update({
            where: { id: payment.orderId },
            data: { reservationExpiresAt: new Date(Date.now() + retryReservationMs()) },
          });
        }

        await mirrorAttempt('failed');

        return tx.payment.update({
          where: { id: payment.id },
          data: { ...providerData, status: 'failed' },
        });
      }

      /*
       * Claim atômico do lifecycle.
       *
       * Somente a transição RESERVED -> COMMITTED executa a baixa de estoque e cupom.
       */
      const claim = await tx.order.updateMany({
        where: {
          id: payment.orderId,
          reservationStatus: ReservationStatus.RESERVED,
        },
        data: {
          reservationStatus: ReservationStatus.COMMITTED,
          status: 'paid',
          paidAt: new Date(),
          ...(reservationExpiresAt ? { reservationExpiresAt } : {}),
        },
      });

      if (claim.count === 0) {
        const currentOrder = await tx.order.findUnique({
          where: { id: payment.orderId },
        });

        if (!currentOrder) {
          throw new ConflictException('Order disappeared during lifecycle update');
        }

        /*
         * Evento repetido: idempotência sem repetir a baixa de estoque.
         */
        if (currentOrder.reservationStatus === ReservationStatus.COMMITTED) {
          await mirrorAttempt('paid');
          return tx.payment.update({
            where: { id: payment.id },
            data: { ...providerData, status: 'paid' },
          });
        }

        throw new ConflictException(
          `Cannot transition reservation from ${
            currentOrder.reservationStatus ?? 'UNCLASSIFIED'
          } to ${ReservationStatus.COMMITTED}`,
        );
      }

      /*
       * Somente agora o estoque físico é efetivamente reduzido.
       */
      await this.commitReservedStock(tx, payment.orderId);

      if (payment.order.couponId) {
        const coupon = await tx.coupon.updateMany({
          where: {
            id: payment.order.couponId,
            reserved: {
              gt: 0,
            },
          },
          data: {
            reserved: {
              decrement: 1,
            },
            used: {
              increment: 1,
            },
          },
        });

        if (coupon.count !== 1) {
          throw new ConflictException('Coupon reservation is inconsistent');
        }
      }

      await mirrorAttempt('paid');

      return tx.payment.update({
        where: { id: payment.id },
        data: {
          ...providerData,
          status: 'paid',
        },
      });
    });
  }

  /**
   * Libera estoque e cupom somente quando é comprovadamente seguro: prazo vencido e
   * nenhuma cobrança em aberto (sem tentativa, ou todas com falha definitiva).
   */
  async releaseExpiredReservation(orderId: string, now = new Date()): Promise<boolean> {
    return this.prisma.$transaction(async (tx) => {
      await lockOrder(tx, orderId);

      const order = await tx.order.findUnique({
        where: { id: orderId },
        include: { payment: { include: { attempts: true } } },
      });

      if (
        !order ||
        order.reservationStatus !== ReservationStatus.RESERVED ||
        !order.reservationExpiresAt ||
        order.reservationExpiresAt > now
      ) {
        return false;
      }

      // Todas as tentativas precisam estar encerradas e sem nada a conferir.
      if (
        order.payment &&
        (order.payment.status !== 'failed' ||
          order.payment.attempts.some(
            (attempt) => attempt.status !== 'failed' || Boolean(attempt.reviewReason),
          ))
      ) {
        return false;
      }

      const claim = await tx.order.updateMany({
        where: { id: orderId, reservationStatus: ReservationStatus.RESERVED },
        data: { reservationStatus: ReservationStatus.RELEASED, status: 'canceled' },
      });
      if (claim.count !== 1) return false;

      await this.releaseStockAndCoupon(tx, order);
      return true;
    });
  }

  private async releaseStockAndCoupon(
    tx: Prisma.TransactionClient,
    order: { id: string; couponId: string | null },
  ) {
    /*
     * O estoque físico permanece intacto. Apenas a reserva é liberada.
     */
    await this.releaseReservedStock(tx, order.id);

    if (order.couponId) {
      const coupon = await tx.coupon.updateMany({
        where: { id: order.couponId, reserved: { gt: 0 } },
        data: { reserved: { decrement: 1 } },
      });

      if (coupon.count !== 1) {
        throw new ConflictException('Coupon reservation is inconsistent');
      }
    }
  }

  /**
   * Liberação decidida pelo administrador para um PIX vencido. O status financeiro não
   * muda: se o dinheiro aparecer depois, o pedido entra em revisão como pago após liberação.
   */
  async releaseUnpaidPix(
    orderId: string,
    responsible: string,
    verified: { attemptId: string; queriedAt: Date },
  ): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await lockOrder(tx, orderId);
      const order = await tx.order.findUnique({
        where: { id: orderId },
        include: { payment: { include: { attempts: true } } },
      });
      if (!order) throw new ConflictException('Pedido não encontrado.');
      const blocker = manualReleaseBlocker(order);
      if (blocker || !order.payment) throw new ConflictException(blocker);

      // Entre a consulta e o bloqueio nada pode ter mudado.
      const latest = await latestAttempt(tx, order.payment.id);
      const news = await tx.paymentLog.findFirst({
        where: {
          paymentId: order.payment.id,
          type: 'WEBHOOK_RECEIVED',
          createdAt: { gte: verified.queriedAt },
        },
      });
      if (latest?.id !== verified.attemptId || news) {
        throw new ConflictException('A cobrança mudou durante a consulta. Atualize e confira.');
      }

      const claim = await tx.order.updateMany({
        where: { id: orderId, reservationStatus: ReservationStatus.RESERVED },
        data: { reservationStatus: ReservationStatus.RELEASED, status: 'canceled' },
      });
      if (claim.count !== 1) throw new ConflictException('A reserva mudou. Atualize a lista.');
      await this.releaseStockAndCoupon(tx, order);
      await tx.paymentAttempt.updateMany({
        where: { paymentId: order.payment.id, reviewReason: { in: [...UNCERTAIN_REASONS] } },
        data: { reviewReason: null, reviewAt: null },
      });
      await tx.paymentLog.create({
        data: {
          paymentId: order.payment.id,
          type: MANUAL_RELEASE_LOG,
          message: 'Reservation released by an administrator for an unpaid PIX',
          rawPayload: { orderId, responsible },
        },
      });
    });
  }
}
