/** Valor em reais no padrão brasileiro: R$ 1.234,50. */
export function brl(value: number) {
  return Number(value || 0).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
}
