import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import type { PaymentAttempt } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { OrderLifecycleService } from '../../orders/order-lifecycle.service';
import {
  orderReservationMs,
  paymentDrainMode,
  pixGraceMs,
  retryReservationMs,
} from '../../orders/reservation.config';
import { ensureAttempt, flagAttempt, lockOrder } from '../payment-attempts';
import { PaymentReconciliationService } from './payment-reconciliation.service';

const BATCH_SIZE = 50;
const RECHECK_MS = 5 * 60_000;
/** Uma chamada recente ao PagBank ainda pode estar em andamento. */
const IN_FLIGHT_MS = 2 * 60_000;
/** Depois disso o PIX sem confirmação deixa de ser consultado sozinho. */
const MAX_RECHECK_MS = 24 * 60 * 60_000;

export type SweepResult = { released: number; closed: number; kept: number };

type Candidate = {
  id: string;
  reservationExpiresAt: Date | null;
  payment: { id: string; method: string; status: string; updatedAt: Date } | null;
};

@Injectable()
export class ReservationExpiryService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ReservationExpiryService.name);
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly orderLifecycle: OrderLifecycleService,
    private readonly reconciliation: PaymentReconciliationService,
  ) {}

  onModuleInit() {
    const seconds = Number(process.env.RESERVATION_SWEEP_SECONDS ?? 60);
    if (!Number.isFinite(seconds) || seconds <= 0 || process.env.NODE_ENV === 'test') return;
    this.timer = setInterval(() => void this.sweep(), seconds * 1000);
    this.timer.unref();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  /** Nunca lança: uma falha aqui é registrada e tentada de novo no próximo ciclo. */
  async sweep(now = new Date()): Promise<SweepResult> {
    const result: SweepResult = { released: 0, closed: 0, kept: 0 };
    if (this.running) return result;
    this.running = true;

    try {
      const due = { reservationExpiresAt: { lte: now } };
      const orders: Candidate[] = await this.prisma.order.findMany({
        where: {
          reservationStatus: 'RESERVED',
          OR: paymentDrainMode()
            ? [
                due,
                // Só os que podem ser liberados já, para os retidos não ocuparem o lote.
                {
                  payment: {
                    is: {
                      status: 'failed',
                      attempts: { every: { status: 'failed', reviewReason: null } },
                    },
                  },
                },
                { payment: { is: null }, reservationExpiresAt: { not: null } },
              ]
            : [due],
        },
        include: { payment: true },
        orderBy: { reservationExpiresAt: 'asc' },
        take: BATCH_SIZE,
      });

      for (const order of orders) {
        try {
          await this.evaluate(order, now, result);
        } catch (error: unknown) {
          result.kept += 1;
          this.report(`Falha ao avaliar a reserva do pedido ${order.id}`, error);
          await this.moveDeadline(order, new Date(now.getTime() + RECHECK_MS)).catch(
            (failure: unknown) => this.report('Falha ao adiar a reserva', failure),
          );
        }
      }
    } catch (error: unknown) {
      this.report('Falha na varredura de reservas', error);
    } finally {
      this.running = false;
    }

    return result;
  }

  private report(message: string, error: unknown) {
    this.logger.error(
      `${message}: ${error instanceof Error ? error.message : 'erro desconhecido'}`,
    );
  }

  /**
   * Altera o prazo somente se ninguém o alterou desde a leitura, para nunca sobrescrever
   * o prazo de uma tentativa aberta nesse intervalo.
   */
  private async moveDeadline(order: Candidate, deadline: Date | null) {
    await this.prisma.order.updateMany({
      where: {
        id: order.id,
        reservationStatus: 'RESERVED',
        reservationExpiresAt: order.reservationExpiresAt,
      },
      data: { reservationExpiresAt: deadline },
    });
  }

  private async evaluate(order: Candidate, now: Date, result: SweepResult) {
    const payment = order.payment;
    if (!payment || payment.status === 'failed') {
      // No modo de drenagem não se espera a janela: nenhuma cobrança nova pode começar.
      const window = Math.max(retryReservationMs(), orderReservationMs());
      const reference = paymentDrainMode() ? new Date(now.getTime() + window) : now;
      if (await this.orderLifecycle.releaseExpiredReservation(order.id, reference)) {
        result.released += 1;
        return;
      }
      result.kept += 1;
      await this.moveDeadline(order, new Date(now.getTime() + RECHECK_MS));
      return;
    }

    if (
      payment.status === 'processing' &&
      now.getTime() - payment.updatedAt.getTime() < IN_FLIGHT_MS
    ) {
      result.kept += 1;
      return;
    }

    const attempt = await this.prisma.$transaction(async (tx) => {
      await lockOrder(tx, order.id);
      return ensureAttempt(tx, payment.id);
    });
    if (!attempt) return;

    if (!attempt.providerRef) {
      // Sem referência não há o que consultar: fica para revisão manual.
      await this.keepForReview(order, attempt, 'unknown_result', null);
      result.kept += 1;
      return;
    }

    const confirmed = attempt.method === 'pix' ? attempt.expiresAt : null;
    if (confirmed && confirmed.getTime() + pixGraceMs() > now.getTime()) {
      await this.moveDeadline(order, new Date(confirmed.getTime() + pixGraceMs()));
      result.kept += 1;
      return;
    }

    // A consulta aplica pelo fluxo compartilhado o que o PagBank declarar.
    const check = await this.reconciliation.reconcileOrder(order.id);
    if (check.status === 'failed' || check.status === 'paid') {
      // Só o provedor encerra uma cobrança; o prazo local nunca faz isso.
      result.closed += 1;
      return;
    }

    result.kept += 1;
    // A consulta pode ter trazido a validade ou mudado o prazo: decide pelo estado atual.
    const fresh = await this.prisma.order.findUnique({
      where: { id: order.id },
      include: { payment: { include: { attempts: { orderBy: { number: 'desc' }, take: 1 } } } },
    });
    const latest = fresh?.payment?.attempts[0];
    if (!fresh || latest?.id !== attempt.id) return;
    // Só adota um prazo novo se foi a própria consulta que o gravou (a validade recebida).
    if (latest.expiresAt && fresh.reservationExpiresAt?.getTime() === latest.expiresAt.getTime()) {
      order = { ...order, reservationExpiresAt: fresh.reservationExpiresAt };
    }
    const validity = attempt.method === 'pix' ? latest.expiresAt : null;
    if (validity && validity.getTime() + pixGraceMs() > now.getTime()) {
      await this.moveDeadline(order, new Date(validity.getTime() + pixGraceMs()));
      return;
    }
    if (attempt.method !== 'pix') {
      await this.keepForReview(order, attempt, 'payment_in_analysis', RECHECK_MS, now);
    } else if (!validity) {
      await this.keepForReview(order, attempt, 'pix_expiry_unknown', null);
    } else {
      const overdue = now.getTime() - validity.getTime() > MAX_RECHECK_MS;
      await this.keepForReview(
        order,
        attempt,
        'pix_expiry_not_confirmed',
        overdue ? null : RECHECK_MS,
        now,
      );
    }
  }

  /** Mantém a reserva, sinaliza para o painel e agenda (ou não) nova consulta. */
  private async keepForReview(
    order: Candidate,
    attempt: PaymentAttempt,
    reason: string,
    recheckMs: number | null,
    now = new Date(),
  ) {
    await this.prisma.$transaction(async (tx) => {
      await lockOrder(tx, order.id);
      await flagAttempt(tx, attempt.id, reason);
    });
    await this.moveDeadline(order, recheckMs === null ? null : new Date(now.getTime() + recheckMs));
    await this.prisma.paymentLog.create({
      data: {
        paymentId: attempt.paymentId,
        type: 'RECONCILIATION_MANUAL_REVIEW',
        message: 'Reservation kept for manual review',
        rawPayload: { reason, attempt: attempt.number },
      },
    });
  }
}
