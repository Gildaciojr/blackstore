import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, type Payment, type PaymentAttempt } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { OrderLifecycleService } from '../../orders/order-lifecycle.service';
import { CreatePaymentDto } from '../dto/create-payment.dto';
import { WebhookPaymentDto } from '../dto/webhook-payment.dto';
import {
  createPagbankIdempotencyKey,
  isSupportedPagbankStatus,
  isPagbankResultUnknown,
  mapPagbankStatus,
  PagbankProvider,
  type PagbankPaymentResult,
  type PagbankPaymentStatus,
} from './pagbank.provider';
import { decidePaymentTransition } from './payment-state-machine';
import {
  MAX_PAYMENT_ATTEMPTS,
  paymentDrainMode,
  pixTtlMs,
  retryReservationMs,
} from '../../orders/reservation.config';
import {
  attemptIdempotencyKey,
  ensureAttempt,
  flagAttempt,
  latestAttempt,
  lockOrder,
} from '../payment-attempts';

const PROCESSING_LEASE_MS = 30_000;
const RELEASED_MESSAGE =
  'A reserva deste pedido expirou e os itens voltaram ao estoque. Adicione os produtos novamente para comprar.';

export function amountToCents(amount: number): number {
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new BadRequestException('Invalid order amount');
  }

  const amountInCents = Math.round((amount + Number.EPSILON) * 100);

  if (!Number.isInteger(amountInCents) || amountInCents <= 0) {
    throw new BadRequestException('Invalid order amount');
  }

  return amountInCents;
}

export type ProviderEventSource = 'synchronous' | 'webhook' | 'reconciliation';

export type ProviderEventContext = {
  source: ProviderEventSource;
  providerStatus: string;
  providerOrderId: string | null;
  providerChargeId: string | null;
  referenceId: string | null;
  amountCents: number | null;
  currency: string | null;
};

export type ProviderPaymentData = {
  qrCode?: string | null;
  qrCodeText?: string | null;
  cardLast4?: string | null;
  cardBrand?: string | null;
};

type Claim = {
  payment: Payment;
  attempt: PaymentAttempt | null;
  claimed: boolean;
  /** Reenvio de um PIX cujo primeiro envio ficou sem resposta. */
  resend?: boolean;
};
const DRAIN_MESSAGE = 'A loja está em manutenção e não está iniciando cobranças agora.';

export type ProviderEventOutcome = {
  payment: Payment;
  outcome: 'processed' | 'duplicate' | 'ignored' | 'manual_review';
  reason: string;
};

@Injectable()
export class PaymentService {
  private readonly pagbank = new PagbankProvider();

  constructor(
    private readonly prisma: PrismaService,
    private readonly orderLifecycle: OrderLifecycleService,
  ) {}

  private auditPayload(context: ProviderEventContext, extra: Record<string, unknown> = {}) {
    return {
      source: context.source,
      providerStatus: context.providerStatus,
      providerOrderId: context.providerOrderId,
      providerChargeId: context.providerChargeId,
      referenceId: context.referenceId,
      amountCents: context.amountCents,
      currency: context.currency,
      ...extra,
    } as Prisma.InputJsonObject;
  }

  private async audit(
    paymentId: string,
    type: string,
    message: string,
    payload?: Prisma.InputJsonObject,
  ) {
    await this.prisma.paymentLog.create({
      data: {
        paymentId,
        type,
        message,
        rawPayload: payload,
      },
    });
  }

  private identifierConflict(payment: Payment, context: ProviderEventContext): string | null {
    if (context.providerOrderId && !context.providerOrderId.startsWith('ORDE_')) {
      return 'provider_order_id_invalid';
    }
    if (context.providerChargeId && !context.providerChargeId.startsWith('CHAR_')) {
      return 'provider_charge_id_invalid';
    }
    if (context.referenceId && context.referenceId !== payment.orderId) {
      return 'reference_id_mismatch';
    }
    if (
      payment.providerRef &&
      context.providerOrderId &&
      payment.providerRef !== context.providerOrderId
    ) {
      return 'provider_order_id_mismatch';
    }
    if (
      payment.providerId &&
      context.providerChargeId &&
      payment.providerId !== context.providerChargeId
    ) {
      return 'provider_charge_id_mismatch';
    }
    return null;
  }

  /**
   * Grava identificadores ainda ausentes, com o pedido bloqueado e somente se a
   * tentativa de origem continuar sendo a atual.
   */
  private async claimMissingProviderIdentifiers(
    payment: Payment,
    attempt: PaymentAttempt | null,
    context: ProviderEventContext,
  ): Promise<{ payment: Payment; conflict: string | null }> {
    const claims = [
      {
        field: 'providerRef' as const,
        value: context.providerOrderId,
        conflict: 'provider_order_id_mismatch',
      },
      {
        field: 'providerId' as const,
        value: context.providerChargeId,
        conflict: 'provider_charge_id_mismatch',
      },
    ];
    if (!claims.some((claim) => claim.value && !payment[claim.field])) {
      return { payment, conflict: null };
    }

    return this.prisma.$transaction(async (tx) => {
      await lockOrder(tx, payment.orderId);
      const latest = await latestAttempt(tx, payment.id);
      if (attempt && latest && latest.id !== attempt.id) {
        return { payment, conflict: 'superseded_attempt' };
      }

      let current = payment;
      for (const claim of claims) {
        if (!claim.value || current[claim.field]) continue;
        const updated = await tx.payment.updateMany({
          where: { id: current.id, [claim.field]: null },
          data: { [claim.field]: claim.value },
        });
        if (updated.count === 1) {
          current = { ...current, [claim.field]: claim.value };
        } else {
          const winner = await tx.payment.findUnique({ where: { id: current.id } });
          if (!winner || winner[claim.field] !== claim.value) {
            return { payment: winner ?? current, conflict: claim.conflict };
          }
          current = winner;
        }
        if (latest) {
          await tx.paymentAttempt.update({
            where: { id: latest.id },
            data: { [claim.field]: claim.value },
          });
        }
      }

      return { payment: current, conflict: null };
    });
  }

  /** Registra, na tentativa de origem, que há algo a conferir manualmente. */
  private async flagReview(
    payment: { id: string; orderId: string },
    attemptId: string | undefined,
    reason: string,
    paid = false,
  ) {
    await this.prisma.$transaction(async (tx) => {
      await lockOrder(tx, payment.orderId);
      const id = attemptId ?? (await ensureAttempt(tx, payment.id))?.id;
      if (!id) return;
      if (paid) await tx.paymentAttempt.update({ where: { id }, data: { status: 'paid' } });
      await flagAttempt(tx, id, reason);
    });
  }

  async processProviderEvent(
    paymentId: string,
    incomingStatus: PagbankPaymentStatus,
    context: ProviderEventContext,
    providerData: ProviderPaymentData = {},
    reservationExpiresAt?: Date | null,
    attemptId?: string,
  ): Promise<ProviderEventOutcome> {
    // Tentativa que originou o evento. Sem indicação, a atual neste momento.
    const latest = await latestAttempt(this.prisma, paymentId);
    const attempt =
      attemptId && latest?.id !== attemptId
        ? await this.prisma.paymentAttempt.findUnique({ where: { id: attemptId } })
        : latest;
    let payment = await this.prisma.payment.findUnique({
      where: { id: paymentId },
      include: { order: true },
    });
    if (!payment) throw new ConflictException('Payment disappeared during provider event');

    if (attempt && latest && attempt.id !== latest.id) {
      return this.recordPreviousAttemptEvent(payment, attempt, incomingStatus, context);
    }

    const identifierConflict = this.identifierConflict(payment, context);
    if (identifierConflict) {
      if (incomingStatus === 'paid') {
        await this.flagReview(payment, attempt?.id, 'paid_with_conflicting_identifiers');
      }
      await this.audit(
        payment.id,
        'STATUS_IGNORED',
        'Provider event rejected because identifiers are inconsistent',
        this.auditPayload(context, { reason: identifierConflict }),
      );
      return { payment, outcome: 'ignored', reason: identifierConflict };
    }

    const identifierClaim = await this.claimMissingProviderIdentifiers(payment, attempt, context);
    payment = { ...identifierClaim.payment, order: payment.order };
    if (identifierClaim.conflict) {
      await this.audit(
        payment.id,
        'STATUS_IGNORED',
        'Provider event lost an identifier claim to a contradictory event',
        this.auditPayload(context, { reason: identifierClaim.conflict }),
      );
      return { payment, outcome: 'ignored', reason: identifierClaim.conflict };
    }

    if (incomingStatus === 'paid') {
      const expectedAmountCents = amountToCents(payment.order.total);
      if (!Number.isInteger(context.amountCents)) {
        await this.audit(
          payment.id,
          'AMOUNT_MISMATCH',
          'PAID event ignored because provider amount is missing',
          this.auditPayload(context, { expectedAmountCents, reason: 'provider_amount_missing' }),
        );
        if (payment.status === 'processing') {
          await this.orderLifecycle.applyPaymentStatus(
            payment.id,
            'pending',
            {
              providerRef: context.providerOrderId ?? payment.providerRef,
              providerId: context.providerChargeId ?? payment.providerId,
            },
            null,
            attempt?.id,
          );
        }
        await this.flagReview(payment, attempt?.id, 'paid_amount_mismatch');
        return { payment, outcome: 'ignored', reason: 'provider_amount_missing' };
      }
      if (
        context.amountCents !== expectedAmountCents ||
        (context.currency !== null && context.currency !== 'BRL')
      ) {
        const reason =
          context.currency !== null && context.currency !== 'BRL'
            ? 'provider_currency_mismatch'
            : 'provider_amount_mismatch';
        await this.audit(
          payment.id,
          'AMOUNT_MISMATCH',
          'PAID event ignored because provider amount differs from Order total',
          this.auditPayload(context, { expectedAmountCents, reason }),
        );
        if (payment.status === 'processing') {
          await this.orderLifecycle.applyPaymentStatus(
            payment.id,
            'pending',
            {
              providerRef: context.providerOrderId ?? payment.providerRef,
              providerId: context.providerChargeId ?? payment.providerId,
            },
            null,
            attempt?.id,
          );
        }
        await this.flagReview(payment, attempt?.id, 'paid_amount_mismatch');
        return { payment, outcome: 'ignored', reason };
      }
    }

    let decision = decidePaymentTransition(payment.status, incomingStatus);
    // Resposta pendente que completa dados ainda ausentes (QR Code ou validade confirmada).
    if (
      decision.action === 'duplicate' &&
      incomingStatus === 'pending' &&
      ((providerData.qrCodeText && !payment.qrCodeText) ||
        (reservationExpiresAt && attempt && !attempt.expiresAt))
    ) {
      decision = { action: 'apply', reason: 'pending_details_completed' };
    }
    if (decision.action === 'manual_review') {
      await this.flagReview(
        payment,
        attempt?.id,
        payment.order.reservationStatus === 'RELEASED'
          ? 'paid_after_release'
          : 'paid_after_failure',
        true,
      );
    }
    if (decision.action !== 'apply') {
      const type =
        decision.action === 'duplicate' && context.source === 'webhook'
          ? 'WEBHOOK_DUPLICATE'
          : 'STATUS_IGNORED';
      await this.audit(
        payment.id,
        type,
        decision.action === 'manual_review'
          ? 'Provider event requires manual review'
          : 'Provider event produced no state transition',
        this.auditPayload(context, { reason: decision.reason, currentStatus: payment.status }),
      );
      return {
        payment,
        outcome:
          decision.action === 'manual_review'
            ? 'manual_review'
            : decision.action === 'ignore'
              ? 'ignored'
              : 'duplicate',
        reason: decision.reason,
      };
    }

    let updated: Payment;
    try {
      updated = await this.orderLifecycle.applyPaymentStatus(
        payment.id,
        incomingStatus,
        {
          providerRef: context.providerOrderId ?? payment.providerRef,
          providerId: context.providerChargeId ?? payment.providerId,
          ...providerData,
        },
        reservationExpiresAt,
        attempt?.id,
      );
    } catch (error: unknown) {
      // A expiração venceu a corrida: o dinheiro entrou para um pedido já liberado.
      if (incomingStatus !== 'paid' || !(error instanceof ConflictException)) throw error;
      const order = await this.prisma.order.findUnique({ where: { id: payment.orderId } });
      if (order?.reservationStatus !== 'RELEASED') throw error;
      const reason = 'paid_after_reservation_release';
      await this.flagReview(payment, attempt?.id, 'paid_after_release', true);
      await this.audit(
        payment.id,
        'STATUS_IGNORED',
        'Provider event requires manual review',
        this.auditPayload(context, { reason }),
      );
      return { payment, outcome: 'manual_review', reason };
    }
    if (updated.status !== incomingStatus) {
      return { payment: updated, outcome: 'ignored', reason: 'superseded_attempt' };
    }
    await this.audit(
      payment.id,
      'STATUS_TRANSITION',
      `Payment transitioned from ${payment.status} to ${incomingStatus}`,
      this.auditPayload(context, { from: payment.status, to: incomingStatus }),
    );
    if (incomingStatus === 'paid' || incomingStatus === 'failed') {
      await this.audit(
        payment.id,
        incomingStatus === 'paid' ? 'LIFECYCLE_COMMITTED' : 'LIFECYCLE_HELD_FOR_RETRY',
        incomingStatus === 'paid'
          ? 'Order reservation committed atomically'
          : 'Order reservation preserved for a new attempt',
        this.auditPayload(context),
      );
    }
    return { payment: updated, outcome: 'processed', reason: decision.reason };
  }

  private paymentFields(order: { total: number }, data: CreatePaymentDto) {
    return {
      method: data.method,
      status: 'processing',
      amount: order.total,
      provider: 'pagbank',
      cardHolderName: data.method === 'card' ? (data.holderName ?? null) : null,
      installments: data.method === 'card' ? (data.installments ?? 1) : null,
    };
  }

  private attemptFields(
    order: { id: string; total: number },
    data: CreatePaymentDto,
    number: number,
  ) {
    return {
      number,
      method: data.method,
      status: 'processing',
      amount: order.total,
      idempotencyKey: attemptIdempotencyKey(order.id, data.method, number),
      requestedExpiresAt: data.method === 'pix' ? new Date(Date.now() + pixTtlMs()) : null,
    };
  }

  /** Bloqueia o pedido e confirma que ele ainda aceita cobrança. */
  private async assertPayable(tx: Prisma.TransactionClient, orderId: string) {
    await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "Order" WHERE "id" = ${orderId} FOR UPDATE`);
    const order = await tx.order.findUnique({ where: { id: orderId } });
    if (!order || order.reservationStatus === 'RELEASED') {
      throw new ConflictException(RELEASED_MESSAGE);
    }
    return order;
  }

  /** Prazo da reserva enquanto a cobrança está em andamento. */
  private holdUntil(requestedExpiresAt: Date | null, current: Date | null) {
    if (requestedExpiresAt) return requestedExpiresAt;
    const window = new Date(Date.now() + retryReservationMs());
    return current && current > window ? current : window;
  }

  /**
   * Nova tentativa no mesmo pedido: só com pedido explícito do cliente sobre a falha
   * atual, todas as anteriores encerradas e nada pendente de revisão.
   */
  private async startNewAttempt(
    order: { id: string; total: number },
    data: CreatePaymentDto,
  ): Promise<Claim> {
    return this.prisma.$transaction(async (tx) => {
      const current = await this.assertPayable(tx, order.id);
      const payment = await tx.payment.findUnique({ where: { orderId: order.id } });
      if (!payment) throw new ConflictException('Payment reservation disappeared');
      const previous = await ensureAttempt(tx, payment.id);

      // Outro clique já abriu a tentativa, ou a requisição é uma repetição atrasada.
      if (!previous || payment.status !== 'failed' || data.afterAttempt !== previous.number) {
        return { payment, attempt: previous, claimed: false };
      }
      if (paymentDrainMode()) {
        throw new ConflictException(
          'A loja está em manutenção e não está aceitando novas tentativas agora.',
        );
      }
      if (current.reservationExpiresAt && current.reservationExpiresAt <= new Date()) {
        throw new ConflictException(RELEASED_MESSAGE);
      }
      const unsettled = await tx.paymentAttempt.findFirst({
        where: {
          paymentId: payment.id,
          OR: [{ status: 'paid' }, { reviewReason: { not: null } }],
        },
      });
      if (unsettled) {
        throw new ConflictException(
          'Este pedido tem um pagamento em análise pela loja. Não pague novamente.',
        );
      }
      const number = previous.number + 1;
      if (number > MAX_PAYMENT_ATTEMPTS) {
        throw new ConflictException(
          'Limite de tentativas de pagamento atingido para este pedido. Fale com a loja.',
        );
      }

      // Cada tentativa anterior precisa estar definitivamente encerrada. A atual vale se o
      // encerramento registrado no Payment for da mesma cobrança.
      const open = await tx.paymentAttempt.findFirst({
        where: {
          paymentId: payment.id,
          status: { not: 'failed' },
          NOT: { id: previous.id },
        },
      });
      const sameCharge =
        Boolean(payment.providerRef) && previous.providerRef === payment.providerRef;
      if (open || (previous.status !== 'failed' && !sameCharge)) {
        throw new ConflictException(
          'Ainda há uma cobrança anterior sem encerramento confirmado. Fale com a loja.',
        );
      }

      // Guarda os identificadores da tentativa anterior antes de reaproveitar o Payment.
      await tx.paymentAttempt.update({
        where: { id: previous.id },
        data: {
          status: 'failed',
          providerRef: payment.providerRef,
          providerId: payment.providerId,
          qrCode: payment.qrCode,
          qrCodeText: payment.qrCodeText,
        },
      });

      const fields = this.attemptFields(order, data, number);
      const attempt = await tx.paymentAttempt.create({
        data: { paymentId: payment.id, ...fields },
      });
      const updated = await tx.payment.update({
        where: { id: payment.id },
        data: {
          ...this.paymentFields(order, data),
          providerRef: null,
          providerId: null,
          qrCode: null,
          qrCodeText: null,
          cardLast4: null,
          cardBrand: null,
        },
      });
      await tx.order.update({
        where: { id: order.id },
        data: {
          reservationExpiresAt: this.holdUntil(
            fields.requestedExpiresAt,
            current.reservationExpiresAt,
          ),
        },
      });

      return { payment: updated, attempt, claimed: true };
    });
  }

  private async reservePayment(
    order: { id: string; total: number },
    data: CreatePaymentDto,
  ): Promise<Claim> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const current = await this.assertPayable(tx, order.id);
        if (paymentDrainMode()) {
          const existing = await tx.payment.findUnique({ where: { orderId: order.id } });
          if (!existing) throw new ConflictException(DRAIN_MESSAGE);
        }
        const fields = this.attemptFields(order, data, 1);
        const payment = await tx.payment.create({
          data: { orderId: order.id, ...this.paymentFields(order, data) },
        });
        const attempt = await tx.paymentAttempt.create({
          data: { paymentId: payment.id, ...fields },
        });
        const hold = this.holdUntil(
          fields.requestedExpiresAt,
          current.reservationExpiresAt ?? null,
        );
        // Só encurta ou estende quando há um prazo a ajustar.
        if (
          fields.requestedExpiresAt ||
          (current.reservationExpiresAt && current.reservationExpiresAt < hold)
        ) {
          await tx.order.update({
            where: { id: order.id },
            data: { reservationExpiresAt: hold },
          });
        }
        return { payment, attempt, claimed: true };
      });
    } catch (error: unknown) {
      if ((error as { code?: string }).code !== 'P2002') throw error;
    }

    const existing = await this.prisma.payment.findUnique({ where: { orderId: order.id } });

    if (!existing) {
      throw new ConflictException('Payment reservation conflict');
    }

    if (existing.status === 'failed') {
      return this.startNewAttempt(order, data);
    }

    if (existing.method !== data.method) {
      throw new ConflictException(
        'Já existe um pagamento em aberto para este pedido por outro método. Aguarde a confirmação ou o vencimento antes de trocar.',
      );
    }

    const unchanged = { payment: existing, attempt: null, claimed: false };

    // Cartão com resultado desconhecido nunca é reenviado: o token novo poderia cobrar outra vez.
    if (
      existing.method === 'card' ||
      existing.providerRef ||
      existing.providerId ||
      existing.qrCode ||
      existing.status === 'paid'
    ) {
      return unchanged;
    }

    const leaseIsActive =
      existing.status === 'processing' &&
      Date.now() - existing.updatedAt.getTime() < PROCESSING_LEASE_MS;

    if (leaseIsActive) return unchanged;

    // Reenvio do PIX: só com o estado conferido dentro do bloqueio do pedido.
    return this.prisma.$transaction(async (tx) => {
      await this.assertPayable(tx, order.id);
      const attempt = await ensureAttempt(tx, existing.id);
      // PIX sem a validade original registrada (legado) ou já vencida nunca é reenviado.
      if (!attempt?.requestedExpiresAt || attempt.requestedExpiresAt <= new Date()) {
        if (!attempt) return unchanged;
        await flagAttempt(tx, attempt.id, 'unknown_result');
        return unchanged;
      }
      if (paymentDrainMode()) return unchanged;
      const claim = await tx.payment.updateMany({
        where: {
          id: existing.id,
          status: existing.status,
          updatedAt: existing.updatedAt,
          providerRef: null,
          providerId: null,
        },
        data: { status: 'processing' },
      });

      if (claim.count === 0) {
        const winner = await tx.payment.findUnique({ where: { orderId: order.id } });
        if (!winner) throw new ConflictException('Payment reservation disappeared');
        return { payment: winner, attempt, claimed: false };
      }

      return {
        payment: { ...existing, status: 'processing', updatedAt: new Date() },
        attempt,
        claimed: true,
        resend: true,
      };
    });
  }

  private async persistProviderResult(
    payment: Payment,
    result: PagbankPaymentResult,
    attemptId?: string,
  ) {
    const parsedExpiration = result.qrCodeExpiration ? new Date(result.qrCodeExpiration) : null;
    const reservationExpiresAt =
      parsedExpiration && !Number.isNaN(parsedExpiration.getTime()) ? parsedExpiration : null;

    const outcome = await this.processProviderEvent(
      payment.id,
      result.status,
      {
        source: 'synchronous',
        providerStatus: result.status,
        providerOrderId: result.providerRef,
        providerChargeId: result.providerId,
        referenceId: payment.orderId,
        amountCents: result.providerAmountCents,
        currency: 'BRL',
      },
      {
        qrCode: result.qrCode,
        qrCodeText: result.qrCodeText,
        cardLast4: result.cardLast4,
        cardBrand: result.cardBrand,
      },
      reservationExpiresAt,
      attemptId,
    );
    if (
      result.status === 'paid' &&
      outcome.outcome !== 'processed' &&
      outcome.outcome !== 'duplicate'
    ) {
      throw new ConflictException(`Provider PAID result requires review: ${outcome.reason}`);
    }
    return outcome.payment;
  }

  async createPayment(data: CreatePaymentDto, authenticatedCustomerId: string) {
    const order = await this.prisma.order.findUnique({ where: { id: data.orderId } });

    if (!order) throw new NotFoundException('Order not found');
    if (order.customerId !== authenticatedCustomerId) {
      throw new ForbiddenException('Order does not belong to authenticated customer');
    }
    if (order.reservationStatus === 'RELEASED') {
      throw new ConflictException(RELEASED_MESSAGE);
    }
    if (!order.reservationStatus) {
      throw new ConflictException('Order reservation is not classified');
    }

    const amountInCents = amountToCents(order.total);

    if (data.method === 'card' && !data.cardToken) {
      throw new BadRequestException('Token do cartão é obrigatório');
    }

    const customer = await this.prisma.customer.findUnique({ where: { id: order.customerId } });

    if (!customer) throw new NotFoundException('Customer not found');
    if (!customer.cpf) {
      throw new BadRequestException('O cadastro do cliente está incompleto. CPF obrigatório.');
    }

    const reservation = await this.reservePayment(order, data);
    if (!reservation.claimed) return reservation.payment;

    const payment = reservation.payment;
    await this.audit(
      payment.id,
      'PAYMENT_CREATED',
      'Local Payment created before provider request',
      {
        source: 'synchronous',
        method: data.method,
        orderId: order.id,
        amountCents: amountInCents,
      },
    );
    const attempt = reservation.attempt;
    const idempotencyKey =
      attempt?.idempotencyKey ?? createPagbankIdempotencyKey(order.id, data.method);
    const common = {
      referenceId: order.id,
      amountInCents,
      description: `Pedido ${order.id}`,
      idempotencyKey,
      expirationDate: (
        attempt?.requestedExpiresAt ?? new Date(order.createdAt.getTime() + 2 * 60 * 60 * 1000)
      ).toISOString(),
      customer: {
        name: `${customer.name} ${customer.surname}`,
        email: customer.email,
        tax_id: customer.cpf,
        phone: customer.phone,
      },
    };

    let result: PagbankPaymentResult;

    try {
      result =
        data.method === 'pix'
          ? await this.pagbank.createPixPayment(common)
          : await this.pagbank.createCardPayment({
              ...common,
              cardToken: data.cardToken as string,
              installments: data.installments ?? 1,
              holderName: data.holderName ?? `${customer.name} ${customer.surname}`,
            });
    } catch (error: unknown) {
      // Num reenvio, um erro não prova que o primeiro envio deixou de criar a cobrança.
      const unknownResult = Boolean(reservation.resend) || isPagbankResultUnknown(error);
      await this.audit(
        payment.id,
        'PROVIDER_REQUEST_FAILED',
        unknownResult
          ? 'Provider outcome is unknown and remains recoverable'
          : 'Provider request failed definitively',
        { source: 'synchronous', outcomeUnknown: unknownResult },
      );
      await this.orderLifecycle.applyPaymentStatus(
        payment.id,
        unknownResult ? 'pending' : 'failed',
        {},
        null,
        attempt?.id,
      );
      if (unknownResult && (data.method === 'card' || reservation.resend)) {
        await this.flagReview(payment, attempt?.id, 'unknown_result');
      }
      throw error;
    }

    await this.audit(payment.id, 'PROVIDER_REQUEST_ACCEPTED', 'Provider returned a response', {
      source: 'synchronous',
      providerStatus: result.status,
      providerOrderId: result.providerRef,
      providerChargeId: result.providerId,
      amountCents: result.providerAmountCents,
    });

    return this.persistProviderResult(payment, result, attempt?.id);
  }

  /**
   * Webhook atrasado de uma tentativa já substituída: fica registrado nela e nunca
   * altera a tentativa atual. Um PAID aqui é dinheiro a conferir manualmente.
   */
  private async recordPreviousAttemptEvent(
    payment: Payment,
    attempt: PaymentAttempt,
    status: PagbankPaymentStatus,
    context: ProviderEventContext,
  ): Promise<ProviderEventOutcome> {
    const paid = status === 'paid';
    // Os identificadores ficam na tentativa de origem, nunca na atual.
    if (!attempt.providerRef && context.providerOrderId) {
      await this.prisma.paymentAttempt.updateMany({
        where: { id: attempt.id, providerRef: null },
        data: { providerRef: context.providerOrderId, providerId: context.providerChargeId },
      });
    }
    if (paid) {
      await this.flagReview(payment, attempt.id, 'paid_on_previous_attempt', true);
    }
    const reason = paid ? 'paid_on_previous_attempt' : 'previous_attempt_event';
    await this.audit(
      payment.id,
      paid ? 'RECONCILIATION_MANUAL_REVIEW' : 'STATUS_IGNORED',
      paid
        ? 'Previous attempt was reported as paid and requires manual review'
        : 'Event from a previous attempt was ignored',
      this.auditPayload(context, { reason, attempt: attempt.number }),
    );
    return { payment, outcome: paid ? 'manual_review' : 'ignored', reason };
  }

  /**
   * Descobre a qual pagamento e tentativa pertencem os identificadores. O ID da cobrança
   * tem prioridade sobre o do pedido; a referência local só desempata. Se ainda houver
   * mais de um candidato, ninguém é escolhido.
   */
  private async resolveWebhookTarget(
    providerRef: string | null,
    providerId: string | null,
    localOrderId: string | null,
  ) {
    type Candidate = { payment: Payment; attemptId?: string };
    const search = async (where: { providerId: string } | { providerRef: string }) => {
      const found = new Map<string, Candidate>();
      const attempts = await this.prisma.paymentAttempt.findMany({
        where,
        include: { payment: true },
      });
      for (const attempt of attempts) {
        found.set(attempt.id, { payment: attempt.payment, attemptId: attempt.id });
      }
      for (const payment of await this.prisma.payment.findMany({ where })) {
        const latest = await latestAttempt(this.prisma, payment.id);
        found.set(latest?.id ?? payment.id, { payment, attemptId: latest?.id });
      }
      return [...found.values()];
    };

    let candidates = providerId ? await search({ providerId }) : [];
    if (!candidates.length && providerRef) candidates = await search({ providerRef });

    const referenced = candidates.filter((item) => item.payment.orderId === localOrderId);
    if (referenced.length) candidates = referenced;

    if (candidates.length > 1) return { ambiguous: candidates };
    if (candidates.length === 1) return { target: candidates[0] };
    if (!localOrderId) return {};

    const payment = await this.prisma.payment.findUnique({ where: { orderId: localOrderId } });
    if (!payment) return {};
    // Só a referência local não diz de qual tentativa é o evento quando há mais de uma.
    const attempts = await this.prisma.paymentAttempt.findMany({
      where: { paymentId: payment.id },
    });
    if (attempts.length > 1) return { unattributed: payment };
    return { target: { payment, attemptId: attempts[0]?.id } };
  }

  async confirmWebhook(data: WebhookPaymentDto) {
    const charge = data.charges?.[0];
    const pagbankOrderId = data.id ?? null;
    const chargeId = charge?.id ?? null;
    const localOrderId = data.reference_id ?? null;
    const rawStatus = charge?.status ?? data.status;

    if (!pagbankOrderId && !chargeId && !localOrderId) {
      throw new BadRequestException('Invalid webhook payload');
    }
    if (!isSupportedPagbankStatus(rawStatus)) {
      throw new BadRequestException('Invalid webhook payment status');
    }

    const resolved = await this.resolveWebhookTarget(pagbankOrderId, chargeId, localOrderId);

    if (resolved.ambiguous) {
      const reason = 'ambiguous_identifier';
      for (const candidate of resolved.ambiguous) {
        await this.flagReview(candidate.payment, candidate.attemptId, reason);
        await this.audit(
          candidate.payment.id,
          'RECONCILIATION_MANUAL_REVIEW',
          'Provider identifiers match more than one attempt',
          { source: 'webhook', reason, providerStatus: rawStatus as string },
        );
      }
      return { success: true, outcome: 'manual_review' as const, reason };
    }

    if (resolved.unattributed) {
      const reason = 'unattributed_event';
      // Nenhum status é alterado. Dinheiro informado fica sinalizado para conferência.
      if (mapPagbankStatus(rawStatus) === 'paid') {
        const latest = await latestAttempt(this.prisma, resolved.unattributed.id);
        await this.flagReview(resolved.unattributed, latest?.id, reason);
      }
      await this.audit(
        resolved.unattributed.id,
        'RECONCILIATION_MANUAL_REVIEW',
        'Provider event could not be attributed to one attempt',
        {
          source: 'webhook',
          reason,
          providerStatus: rawStatus as string,
          providerOrderId: pagbankOrderId,
          providerChargeId: chargeId,
        },
      );
      return { success: true, outcome: 'manual_review' as const, reason };
    }

    if (!resolved.target) throw new NotFoundException('Payment not found');
    const { payment, attemptId } = resolved.target;

    const context: ProviderEventContext = {
      source: 'webhook',
      providerStatus: rawStatus as string,
      providerOrderId: pagbankOrderId,
      providerChargeId: chargeId,
      referenceId: localOrderId,
      amountCents: charge?.amount?.value ?? null,
      currency: charge?.amount?.currency ?? null,
    };
    await this.audit(
      payment.id,
      'WEBHOOK_RECEIVED',
      'Authenticated PagBank webhook received',
      this.auditPayload(context),
    );
    const result = await this.processProviderEvent(
      payment.id,
      mapPagbankStatus(rawStatus),
      context,
      {},
      undefined,
      attemptId,
    );

    return { success: true, outcome: result.outcome, reason: result.reason };
  }

  async getPayment(orderId: string, authenticatedCustomerId: string) {
    const payment = await this.prisma.payment.findFirst({
      where: {
        orderId,
        order: { customerId: authenticatedCustomerId },
      },
    });
    if (!payment) return payment;
    const attempt = await latestAttempt(this.prisma, payment.id);
    return { ...payment, attemptNumber: attempt?.number ?? 1 };
  }
}
