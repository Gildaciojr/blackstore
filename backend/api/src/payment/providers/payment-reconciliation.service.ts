import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import {
  createPagbankIdempotencyKey,
  PagbankProvider,
  type PagbankOrderResult,
  type PagbankPaymentResult,
} from './pagbank.provider';
import { PaymentService, type ProviderEventOutcome } from './payment.service';
import { ensureAttempt, flagAttempt, latestAttempt, lockOrder } from '../payment-attempts';
import { manualReleaseBlocker } from '../manual-release';
import { pixGraceMs } from '../../orders/reservation.config';
import { paymentDrainMode } from '../../orders/reservation.config';

const RECONCILIATION_COOLDOWN_MS = 30_000;

@Injectable()
export class PaymentReconciliationService {
  private readonly pagbank = new PagbankProvider();

  constructor(
    private readonly prisma: PrismaService,
    private readonly paymentService: PaymentService,
  ) {}

  private async audit(
    paymentId: string,
    type: string,
    message: string,
    payload: Prisma.InputJsonObject,
  ) {
    await this.prisma.paymentLog.create({
      data: { paymentId, type, message, rawPayload: payload },
    });
  }

  /**
   * Lê juntos, com o pedido bloqueado, os identificadores e a tentativa a que pertencem.
   * Pagamentos sem histórico ganham a tentativa 1.
   */
  private async snapshot(payment: { id: string; orderId: string }) {
    return this.prisma.$transaction(async (tx) => {
      await lockOrder(tx, payment.orderId);
      const current = await tx.payment.findUnique({ where: { id: payment.id } });
      return { current, attempt: await ensureAttempt(tx, payment.id) };
    });
  }

  /** Confere, com o pedido bloqueado, que o reenvio do PIX ainda faz sentido. */
  private async canResendPix(payment: { id: string; orderId: string }, attemptId?: string) {
    return this.prisma.$transaction(async (tx) => {
      await lockOrder(tx, payment.orderId);
      const current = await tx.payment.findUnique({
        where: { id: payment.id },
        include: { order: true },
      });
      const latest = await latestAttempt(tx, payment.id);
      // Sem a validade originalmente enviada, um reenvio poderia criar um PIX diferente.
      return (
        !paymentDrainMode() &&
        current?.order.reservationStatus === 'RESERVED' &&
        current.status === 'pending' &&
        !current.providerRef &&
        (!attemptId || latest?.id === attemptId) &&
        Boolean(latest?.requestedExpiresAt && latest.requestedExpiresAt > new Date())
      );
    });
  }

  private async hasUnknownCreateOutcome(paymentId: string) {
    const latestFailure = await this.prisma.paymentLog.findFirst({
      where: { paymentId, type: 'PROVIDER_REQUEST_FAILED' },
      orderBy: { createdAt: 'desc' },
    });
    const payload = latestFailure?.rawPayload;
    return (
      typeof payload === 'object' &&
      payload !== null &&
      !Array.isArray(payload) &&
      (payload as Record<string, unknown>).outcomeUnknown === true
    );
  }

  private async applyResult(
    paymentId: string,
    result: PagbankOrderResult | PagbankPaymentResult,
    localOrderId: string,
    attemptId?: string,
  ): Promise<ProviderEventOutcome> {
    const expiration = result.qrCodeExpiration ? new Date(result.qrCodeExpiration) : null;
    return this.paymentService.processProviderEvent(
      paymentId,
      result.status,
      {
        source: 'reconciliation',
        providerStatus: 'providerStatus' in result ? result.providerStatus : result.status,
        providerOrderId: result.providerRef,
        providerChargeId: result.providerId,
        referenceId: 'referenceId' in result ? result.referenceId : localOrderId,
        amountCents: result.providerAmountCents,
        currency: 'currency' in result ? result.currency : 'BRL',
      },
      {
        qrCode: result.qrCode,
        qrCodeText: result.qrCodeText,
        cardLast4: result.cardLast4,
        cardBrand: result.cardBrand,
      },
      expiration && !Number.isNaN(expiration.getTime()) ? expiration : null,
      attemptId,
    );
  }

  /**
   * Consulta o PagBank para a tentativa que o administrador quer liberar e só a aprova
   * se a própria resposta atual mostrar o mesmo PIX, sem pagamento e já vencido.
   * Qualquer outro resultado recusa; um pagamento ou encerramento informado é aplicado.
   */
  async verifyUnpaidPix(orderId: string) {
    const payment = await this.prisma.payment.findUnique({
      where: { orderId },
      include: { order: { include: { payment: { include: { attempts: true } } } } },
    });
    if (!payment) throw new NotFoundException('Payment not found');
    const blocker = manualReleaseBlocker(payment.order);
    if (blocker) throw new ConflictException(blocker);

    const claimed = await this.prisma.payment.updateMany({
      where: {
        id: payment.id,
        updatedAt: { lte: new Date(Date.now() - RECONCILIATION_COOLDOWN_MS) },
      },
      data: { updatedAt: new Date() },
    });
    if (claimed.count === 0) {
      throw new ConflictException('Consulta feita há pouco. Aguarde 30 segundos.');
    }

    const { current, attempt } = await this.snapshot(payment);
    if (!current || !attempt?.providerRef || current.providerRef !== attempt.providerRef) {
      throw new ConflictException('A cobrança deste pedido não confere. Atualize a lista.');
    }

    const queriedAt = new Date();
    let result: PagbankOrderResult;
    try {
      result = await this.pagbank.getOrder(attempt.providerRef);
    } catch {
      throw new ConflictException('O PagBank não respondeu. Nada foi liberado.');
    }

    const refuse = async (reason: string, message: string): Promise<never> => {
      await this.audit(payment.id, 'MANUAL_RELEASE_REFUSED', message, {
        orderId,
        attempt: attempt.number,
        reason,
        providerStatus: result.providerStatus,
      });
      throw new ConflictException(message);
    };

    if (
      result.providerRef !== attempt.providerRef ||
      result.referenceId !== orderId ||
      (attempt.providerId && result.providerId && result.providerId !== attempt.providerId)
    ) {
      return refuse('identity_mismatch', 'A resposta do PagBank não é desta cobrança.');
    }
    if (result.status !== 'pending') {
      await this.applyResult(payment.id, result, orderId, attempt.id);
      return refuse(
        'provider_state_changed',
        'O PagBank informou outra situação para este PIX. Atualize a lista e confira.',
      );
    }
    if (result.providerStatus !== 'WAITING') {
      return refuse('not_waiting', 'O pagamento está em análise no PagBank. Nada foi liberado.');
    }
    const validity = result.qrCodeExpiration ? new Date(result.qrCodeExpiration) : null;
    if (
      !validity ||
      Number.isNaN(validity.getTime()) ||
      !result.qrCodeText ||
      !attempt.qrCodeText ||
      result.providerAmountCents === null
    ) {
      return refuse('incomplete_response', 'A resposta do PagBank veio incompleta.');
    }
    if (
      result.qrCodeText !== attempt.qrCodeText ||
      result.providerAmountCents !== Math.round(attempt.amount * 100) ||
      result.currency !== 'BRL' ||
      validity.getTime() !== attempt.expiresAt?.getTime()
    ) {
      return refuse('data_mismatch', 'Os dados do PagBank divergem dos registrados.');
    }
    if (validity.getTime() + pixGraceMs() > Date.now()) {
      return refuse('not_expired', 'O PIX ainda não passou da validade e da tolerância.');
    }

    return { attemptId: attempt.id, queriedAt };
  }

  async reconcileOrder(orderId: string, authenticatedCustomerId?: string) {
    const payment = await this.prisma.payment.findUnique({
      where: { orderId },
      include: { order: { include: { customer: true } } },
    });
    if (!payment) throw new NotFoundException('Payment not found');
    if (authenticatedCustomerId && payment.order.customerId !== authenticatedCustomerId) {
      throw new ForbiddenException('Order does not belong to authenticated customer');
    }
    if (payment.provider !== 'pagbank') {
      throw new ForbiddenException('Payment provider is not supported for reconciliation');
    }

    const claimed = await this.prisma.payment.updateMany({
      where: {
        id: payment.id,
        updatedAt: { lte: new Date(Date.now() - RECONCILIATION_COOLDOWN_MS) },
      },
      data: { updatedAt: new Date() },
    });
    if (claimed.count === 0) {
      return {
        status: payment.status,
        outcome: 'throttled',
        reason: 'reconciliation_cooldown',
        providerRef: payment.providerRef,
        providerId: payment.providerId,
      };
    }

    const startedAt = Date.now();
    await this.audit(payment.id, 'RECONCILIATION_STARTED', 'PagBank reconciliation started', {
      orderId,
      providerRef: payment.providerRef,
      providerId: payment.providerId,
    });

    try {
      // Fixada antes da chamada: a resposta pertence a esta tentativa, mesmo que mude.
      const { current, attempt } = await this.snapshot(payment);
      const providerRef = current ? current.providerRef : payment.providerRef;
      let result: PagbankOrderResult | PagbankPaymentResult;
      if (providerRef) {
        result = await this.pagbank.getOrder(providerRef);
      } else {
        const outcomeUnknown = await this.hasUnknownCreateOutcome(payment.id);
        if (!outcomeUnknown || payment.method !== 'pix') {
          const reason = outcomeUnknown
            ? 'card_retry_requires_original_encrypted_token'
            : 'provider_ref_missing_without_unknown_outcome';
          await this.audit(
            payment.id,
            'RECONCILIATION_MANUAL_REVIEW',
            'Payment cannot be reconciled automatically without providerRef',
            { orderId, reason },
          );
          return {
            status: payment.status,
            outcome: 'manual_review',
            reason,
            providerRef: null,
            providerId: payment.providerId,
          };
        }

        if (!(await this.canResendPix(payment, attempt?.id))) {
          if (attempt && !attempt.requestedExpiresAt) {
            await this.prisma.$transaction(async (tx) => {
              await lockOrder(tx, orderId);
              await flagAttempt(tx, attempt.id, 'unknown_result');
            });
          }
          return {
            status: payment.status,
            outcome: 'manual_review',
            reason: 'pix_resend_not_safe',
            providerRef: null,
            providerId: payment.providerId,
          };
        }
        const customer = payment.order.customer;
        result = await this.pagbank.createPixPayment({
          referenceId: orderId,
          amountInCents: Math.round(payment.order.total * 100),
          description: `Pedido ${orderId}`,
          idempotencyKey: attempt?.idempotencyKey ?? createPagbankIdempotencyKey(orderId, 'pix'),
          // canResendPix garante que a validade original está registrada.
          expirationDate: (attempt?.requestedExpiresAt as Date).toISOString(),
          customer: {
            name: `${customer.name} ${customer.surname}`,
            email: customer.email,
            tax_id: customer.cpf ?? '',
            phone: customer.phone,
          },
        });
      }

      const transition = await this.applyResult(payment.id, result, orderId, attempt?.id);
      const auditType =
        transition.outcome === 'processed'
          ? 'RECONCILIATION_SUCCEEDED'
          : transition.outcome === 'manual_review' || transition.outcome === 'ignored'
            ? 'RECONCILIATION_MANUAL_REVIEW'
            : 'RECONCILIATION_NO_CHANGE';
      await this.audit(payment.id, auditType, 'PagBank reconciliation completed', {
        orderId,
        providerRef: result.providerRef,
        providerId: result.providerId,
        status: result.status,
        outcome: transition.outcome,
        reason: transition.reason,
        durationMs: Date.now() - startedAt,
      });
      return {
        status: transition.payment.status,
        outcome: transition.outcome,
        reason: transition.reason,
        providerRef: transition.payment.providerRef,
        providerId: transition.payment.providerId,
      };
    } catch (error: unknown) {
      const axiosError =
        typeof error === 'object' && error !== null && 'isAxiosError' in error
          ? (error as { response?: { status?: number } })
          : null;
      const httpStatus = axiosError?.response?.status ?? null;
      const reason =
        httpStatus === 404
          ? 'provider_order_not_found'
          : httpStatus === 401 || httpStatus === 403
            ? 'provider_authentication_failed'
            : httpStatus === 408 || httpStatus === 429 || (httpStatus !== null && httpStatus >= 500)
              ? 'provider_temporarily_unavailable'
              : axiosError && !axiosError.response
                ? 'provider_network_error'
                : 'provider_request_failed';
      const manualReview = httpStatus === 404 || httpStatus === 401 || httpStatus === 403;
      await this.audit(
        payment.id,
        manualReview ? 'RECONCILIATION_MANUAL_REVIEW' : 'RECONCILIATION_FAILED',
        'PagBank reconciliation did not change financial state',
        {
          orderId,
          providerRef: payment.providerRef,
          httpStatus,
          reason,
          durationMs: Date.now() - startedAt,
        },
      );
      return {
        status: payment.status,
        outcome: manualReview ? 'manual_review' : 'unavailable',
        reason,
        providerRef: payment.providerRef,
        providerId: payment.providerId,
      };
    }
  }
}
