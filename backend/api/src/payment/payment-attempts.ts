import { createHash } from 'crypto';
import { Prisma, type PaymentAttempt } from '@prisma/client';
import { createPagbankIdempotencyKey } from './providers/pagbank.provider';

/**
 * A tentativa 1 usa exatamente a chave da integração homologada. Somente uma nova tentativa,
 * aberta depois de uma recusa definitiva, ganha outra chave no mesmo formato.
 */
export function attemptIdempotencyKey(orderId: string, method: 'pix' | 'card', number: number) {
  if (number <= 1) return createPagbankIdempotencyKey(orderId, method);
  return createHash('sha256').update(`blackstore:${orderId}:${method}:${number}`).digest('hex');
}

/** Motivos que deixam de valer quando o provedor dá um resultado definitivo. */
export const UNCERTAIN_REASONS: readonly string[] = [
  'unknown_result',
  'pix_expiry_not_confirmed',
  'pix_expiry_unknown',
  'payment_in_analysis',
];

export async function lockOrder(tx: Prisma.TransactionClient, orderId: string) {
  await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "Order" WHERE "id" = ${orderId} FOR UPDATE`);
}

export function latestAttempt(db: Prisma.TransactionClient, paymentId: string) {
  return db.paymentAttempt.findFirst({ where: { paymentId }, orderBy: { number: 'desc' } });
}

/**
 * Pagamentos gravados sem histórico (código anterior, inclusive durante um rollback)
 * ganham a tentativa 1. Exige o pedido já bloqueado pela transação.
 */
export async function ensureAttempt(
  tx: Prisma.TransactionClient,
  paymentId: string,
): Promise<PaymentAttempt | null> {
  const existing = await latestAttempt(tx, paymentId);
  if (existing) return existing;
  const payment = await tx.payment.findUnique({ where: { id: paymentId } });
  if (!payment) return null;
  const method = payment.method === 'card' ? 'card' : 'pix';
  return tx.paymentAttempt.create({
    data: {
      paymentId,
      number: 1,
      method: payment.method,
      status: payment.status,
      amount: payment.amount,
      idempotencyKey: createPagbankIdempotencyKey(payment.orderId, method),
      providerRef: payment.providerRef,
      providerId: payment.providerId,
      qrCode: payment.qrCode,
      qrCodeText: payment.qrCodeText,
    },
  });
}

/** Sinaliza revisão. Um motivo permanente (dinheiro a conferir) nunca é sobrescrito. */
export async function flagAttempt(db: Prisma.TransactionClient, attemptId: string, reason: string) {
  const current = await db.paymentAttempt.findUnique({ where: { id: attemptId } });
  if (!current || current.reviewReason === reason) return;
  if (current.reviewReason && !UNCERTAIN_REASONS.includes(current.reviewReason)) return;
  // Uma dúvida levantada antes de o resultado definitivo chegar não reabre a tentativa.
  const settled = current.status === 'paid' || current.status === 'failed';
  if (settled && UNCERTAIN_REASONS.includes(reason)) return;
  await db.paymentAttempt.update({
    where: { id: attemptId },
    data: { reviewReason: reason, reviewAt: new Date() },
  });
}
