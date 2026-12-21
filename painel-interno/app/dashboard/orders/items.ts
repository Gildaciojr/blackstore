import { OrderItem } from "./types/types";

/**
 * Tamanho registrado no item do pedido. O cadastro atual do produto não é
 * consultado, para não atribuir a uma venda antiga um dado posterior.
 */
export function soldSizeLabel(item: OrderItem): string | null {
  if (item.size) return item.size;

  return item.variantId ? "Não registrado" : null;
}

/**
 * Texto que uma planilha leria como fórmula recebe um apóstrofo na frente. O
 * mesmo vale após ";" e quebras de linha, que o Excel em português pode tratar
 * como início de outra célula. Valores monetários não passam por aqui.
 */
export function csvText(value: string): string {
  return value.replace(/(^|[;\t\r\n])([ ]*)(?=[=+\-@\t\r＝＋－＠])/g, "$1$2'");
}

export function describeOrderItem(item: OrderItem): string {
  const size = soldSizeLabel(item);
  const variant = item.variantId ? `, variação ${item.variantId}` : "";
  const details = size ? ` (tamanho ${size}${variant})` : "";

  return `${item.quantity}x ${item.product.name}${details} - unitário ${item.price.toFixed(2)} - total ${(item.price * item.quantity).toFixed(2)}`;
}
