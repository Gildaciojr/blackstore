/** Regras comerciais publicadas pela API. Preços e totais valem os da API. */
import type { Product, Variant } from "@/lib/parseProduct";

export type SalesChannel = "RETAIL" | "WHOLESALE";

export type CommerceRules = {
  enabled: boolean;
  wholesaleMinPieces: number;
  wholesaleDiscountCents: number;
  preparationMinDays: number;
  preparationMaxDays: number;
};

export const MAX_LINE_QUANTITY = 999;

export function parseCommerceRules(value: unknown): CommerceRules | null {
  if (typeof value !== "object" || value === null) return null;
  const data = value as Record<string, unknown>;
  const number = (key: string) => (Number.isInteger(data[key]) ? (data[key] as number) : null);
  const min = number("wholesaleMinPieces");
  const discount = number("wholesaleDiscountCents");
  const from = number("preparationMinDays");
  const to = number("preparationMaxDays");
  if (typeof data.enabled !== "boolean") return null;
  if (min === null || discount === null || from === null || to === null) return null;
  return {
    enabled: data.enabled,
    wholesaleMinPieces: min,
    wholesaleDiscountCents: discount,
    preparationMinDays: from,
    preparationMaxDays: to,
  };
}

export function preparationMessage(minDays: number, maxDays: number) {
  const days =
    minDays === maxDays
      ? `${maxDays} ${maxDays === 1 ? "dia útil" : "dias úteis"}`
      : `${minDays} a ${maxDays} dias úteis`;
  return `Seu pedido será preparado em ${days} após a confirmação do pagamento. Esse prazo é adicional ao prazo de entrega do frete selecionado.`;
}

export function brl(value: number) {
  return value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

type Priced = Pick<Product, "price" | "wholesalePrice">;
type PricedSize = Pick<Variant, "price" | "wholesalePrice"> | null | undefined;

export const retailPriceOf = (product: Priced, variant?: PricedSize) =>
  variant?.price ?? product.price;

export const wholesalePriceOf = (product: Priced, variant?: PricedSize) =>
  variant ? (variant.wholesalePrice ?? null) : (product.wholesalePrice ?? null);

export const unitPriceOf = (product: Priced, variant: PricedSize, channel: SalesChannel) =>
  (channel === "WHOLESALE" ? wholesalePriceOf(product, variant) : null) ??
  retailPriceOf(product, variant);

/** Menor preço entre os tamanhos e se eles diferem, para mostrar "a partir de". */
export function priceRange(product: {
  price: number;
  variants?: { price?: number }[];
}) {
  const prices = (product.variants ?? []).map((variant) => variant.price ?? product.price);
  if (prices.length === 0) return { min: product.price, varies: false };
  const min = Math.min(...prices);
  return { min, varies: prices.some((price) => price !== min) };
}

/**
 * Quantidade que pode ir para a sacola: 0 indisponível, um número quando o estoque
 * limita (venda sob encomenda desligada) e `undefined` quando não há limite.
 */
export function availableUnits(source: {
  stock?: number;
  available?: boolean;
  maxQuantity?: number | null;
}) {
  if (source.available === false) return 0;
  if (typeof source.maxQuantity === "number") return source.maxQuantity;
  if (source.available === true) return undefined;
  return typeof source.stock === "number" && source.stock <= 0 ? 0 : undefined;
}
