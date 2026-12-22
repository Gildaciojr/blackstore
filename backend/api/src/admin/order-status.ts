/**
 * Fluxo logístico. Só vale para pedidos com pagamento confirmado; o status financeiro
 * é definido exclusivamente pelo ciclo de pagamento. Um passo para trás corrige engano.
 */
export const LOGISTICS_TRANSITIONS: Readonly<Record<string, readonly string[]>> = {
  paid: ['processing', 'shipped'],
  processing: ['shipped'],
  shipped: ['delivered', 'processing'],
  delivered: ['shipped'],
};
