import { Body, Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { AdminJwtGuard } from '../admin/guards/admin-jwt.guard';
import { PrismaService } from '../prisma/prisma.service';
import { OrderLifecycleService } from '../orders/order-lifecycle.service';
import { ReleaseReservationDto } from './dto/release-reservation.dto';
import { MANUAL_RELEASE_LOG, manualReleaseBlocker } from './manual-release';
import { PaymentReconciliationService } from './providers/payment-reconciliation.service';

const STUCK_MS = 2 * 60_000;
const LIMIT = 200;

/**
 * Fila de revisão manual. As ações são a reconciliação e, só para PIX vencido e não pago,
 * a liberação da reserva. O status financeiro nunca é alterado aqui.
 */
@Controller('admin/payment-reviews')
@UseGuards(AdminJwtGuard)
export class AdminPaymentReviewsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly orderLifecycle: OrderLifecycleService,
    private readonly reconciliation: PaymentReconciliationService,
  ) {}

  /** Últimas liberações manuais: quando, qual pedido e quem informou ter liberado. */
  @Get('releases')
  async releases() {
    const logs = await this.prisma.paymentLog.findMany({
      where: { type: MANUAL_RELEASE_LOG },
      orderBy: { createdAt: 'desc' },
      take: 20,
    });
    return logs.map((log) => {
      const payload = log.rawPayload as { orderId: string; responsible: string };
      return { id: log.id, createdAt: log.createdAt, ...payload };
    });
  }

  @Post(':orderId/release')
  async release(@Param('orderId') orderId: string, @Body() data: ReleaseReservationDto) {
    // Consulta atual, presa à tentativa: sem confirmação completa, nada é liberado.
    const verified = await this.reconciliation.verifyUnpaidPix(orderId);
    await this.orderLifecycle.releaseUnpaidPix(orderId, data.responsible.trim(), verified);
    return { released: true };
  }

  @Get()
  async list() {
    const orders = await this.prisma.order.findMany({
      where: {
        OR: [
          { payment: { is: { attempts: { some: { reviewReason: { not: null } } } } } },
          // Reserva parada sem prazo: nada a libera sozinho.
          { reservationStatus: 'RESERVED', reservationExpiresAt: null },
          {
            reservationStatus: 'RESERVED',
            payment: {
              is: { status: 'processing', updatedAt: { lt: new Date(Date.now() - STUCK_MS) } },
            },
          },
        ],
      },
      select: {
        id: true,
        total: true,
        status: true,
        reservationStatus: true,
        createdAt: true,
        customer: { select: { name: true, surname: true } },
        payment: {
          select: {
            method: true,
            status: true,
            updatedAt: true,
            attempts: {
              orderBy: { number: 'asc' },
              select: {
                number: true,
                method: true,
                status: true,
                amount: true,
                providerRef: true,
                expiresAt: true,
                reviewReason: true,
                reviewAt: true,
                createdAt: true,
              },
            },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: LIMIT,
    });

    return orders.map((order) => {
      const flagged = order.payment?.attempts.filter((attempt) => attempt.reviewReason) ?? [];
      const fallback = !order.payment
        ? 'order_without_payment'
        : order.payment.status === 'processing'
          ? 'stuck_processing'
          : 'reservation_without_deadline';
      const canRelease =
        order.payment !== null &&
        manualReleaseBlocker({
          reservationStatus: order.reservationStatus,
          payment: order.payment,
        }) === null;
      return {
        ...order,
        canRelease,
        reasons: flagged.length
          ? [...new Set(flagged.map((attempt) => attempt.reviewReason as string))]
          : [fallback],
        reviewSince: flagged[0]?.reviewAt ?? order.payment?.updatedAt ?? order.createdAt,
      };
    });
  }
}
