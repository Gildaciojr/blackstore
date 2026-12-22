function positiveNumber(name: string, fallback: number): number {
  const value = Number(process.env[name]);
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

const minutes = (value: number) => value * 60_000;

/** Pedido criado sem nenhuma tentativa de pagamento. */
export const orderReservationMs = () => minutes(positiveNumber('RESERVATION_ORDER_MINUTES', 30));
/** Janela para nova tentativa depois de uma falha definitiva. */
export const retryReservationMs = () => minutes(positiveNumber('RESERVATION_RETRY_MINUTES', 30));
/**
 * Preparação de rollback: não abre pedidos nem novas tentativas e libera, pelo caminho
 * seguro, os pedidos com falha definitiva sem esperar a janela de nova tentativa.
 */
export const paymentDrainMode = () => process.env.PAYMENT_DRAIN_MODE === 'true';
/** Validade do QR Code PIX. */
export const pixTtlMs = () => minutes(positiveNumber('PIX_TTL_MINUTES', 30));
/** Tolerância depois do vencimento do PIX antes de consultar o PagBank para encerrar. */
export const pixGraceMs = () => minutes(positiveNumber('PIX_GRACE_MINUTES', 10));

export const MAX_PAYMENT_ATTEMPTS = 5;
