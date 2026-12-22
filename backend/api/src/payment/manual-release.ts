import type { PaymentAttempt } from '@prisma/client';
import { pixGraceMs } from '../orders/reservation.config';
import { UNCERTAIN_REASONS } from './payment-attempts';

export const MANUAL_RELEASE_LOG = 'MANUAL_RESERVATION_RELEASE';

type AttemptState = Pick<
  PaymentAttempt,
  'number' | 'method' | 'status' | 'providerRef' | 'expiresAt' | 'reviewReason'
>;

type Candidate = {
  reservationStatus: string | null;
  payment: { method: string; status: string; attempts: AttemptState[] } | null;
};

/**
 * Por que a reserva não pode ser liberada à mão, ou null quando pode. Só vale para o PIX
 * cuja validade, confirmada pelo PagBank, já passou sem pagamento informado.
 */
export function manualReleaseBlocker(order: Candidate, now = new Date()): string | null {
  const payment = order.payment;
  if (order.reservationStatus !== 'RESERVED') return 'Este pedido não tem estoque reservado.';
  if (!payment || payment.method !== 'pix' || payment.status !== 'pending') {
    return 'A liberação manual vale somente para PIX aguardando pagamento.';
  }
  const attempts = [...payment.attempts].sort((a, b) => a.number - b.number);
  const latest = attempts.pop();
  if (!latest || latest.method !== 'pix' || latest.status !== 'pending' || !latest.providerRef) {
    return 'Não há cobrança PIX identificada no PagBank para conferir.';
  }
  if (!latest.expiresAt || latest.expiresAt.getTime() + pixGraceMs() > now.getTime()) {
    return 'O PIX ainda não passou da validade confirmada pelo PagBank e da tolerância.';
  }
  const unsettled =
    attempts.some((attempt) => attempt.status !== 'failed' || attempt.reviewReason) ||
    (latest.reviewReason !== null && !UNCERTAIN_REASONS.includes(latest.reviewReason));
  return unsettled ? 'Há outro pagamento deste pedido a conferir antes de liberar.' : null;
}
