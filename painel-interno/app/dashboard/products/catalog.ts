import { type CommerceRules } from "@/lib/commerce";
import type { Product, ProductVariant } from "./types/types";

export const toCents = (value: number) => Math.round(value * 100);

/** Preço de varejo de um tamanho, em centavos. */
export const retailCents = (product: Product, variant?: ProductVariant) =>
  variant?.priceCents ?? toCents(product.price);

/** Mesma conta da API; `null` quando a peça fica fora do atacado. */
export function wholesaleCents(
  rules: CommerceRules | undefined,
  retail: number,
  participates: boolean,
): number | null {
  if (!rules?.enabled || !participates || !Number.isFinite(retail)) return null;
  const value = retail - rules.wholesaleDiscountCents;
  return value > 0 ? value : null;
}

export function priceRange(product: Product): { min: number; max: number } {
  const variants = (product.variants ?? []).filter((variant) => variant.active !== false);
  const values =
    variants.length > 0
      ? variants.map((variant) => retailCents(product, variant))
      : [toCents(product.price)];
  return { min: Math.min(...values), max: Math.max(...values) };
}

export const freeStock = (row: { stock: number; reservedStock?: number }) =>
  Math.max(0, row.stock - (row.reservedStock ?? 0));

/** Unidades livres do produto, somando os tamanhos quando há grade. */
export function freeUnits(product: Product): number {
  const variants = product.variants ?? [];
  return variants.length > 0
    ? variants.reduce((sum, variant) => sum + freeStock(variant), 0)
    : freeStock(product);
}

export function reservedUnits(product: Product): number {
  const variants = product.variants ?? [];
  return variants.length > 0
    ? variants.reduce((sum, variant) => sum + (variant.reservedStock ?? 0), 0)
    : (product.reservedStock ?? 0);
}

export const LOW_STOCK = 3;

/** Tamanho com preço muito abaixo do preço-base: costuma ser erro de digitação. */
export function suspiciousSizes(product: Product): ProductVariant["size"][] {
  const base = toCents(product.price);
  return (product.variants ?? [])
    .filter((variant) => variant.priceCents && variant.priceCents * 2 < base)
    .map((variant) => variant.size);
}

export type Filters = {
  q: string;
  categoria: string;
  situacao: "" | "ativo" | "inativo";
  atacado: "" | "sim" | "nao";
  estoque: "" | "com" | "baixo" | "sem";
  ordem: "recentes" | "antigos" | "nome" | "nome-desc" | "menor-preco" | "maior-preco";
  ver: "tabela" | "cartoes";
  p: number;
};

export const DEFAULT_FILTERS: Filters = {
  q: "",
  categoria: "",
  situacao: "",
  atacado: "",
  estoque: "",
  ordem: "recentes",
  ver: "tabela",
  p: 1,
};

const pick = <T extends string>(value: string | null, options: readonly T[], fallback: T): T =>
  options.find((option) => option === value) ?? fallback;

export function readFilters(search: string): Filters {
  const params = new URLSearchParams(search);
  return {
    q: params.get("q") ?? "",
    categoria: params.get("categoria") ?? "",
    situacao: pick(params.get("situacao"), ["", "ativo", "inativo"], ""),
    atacado: pick(params.get("atacado"), ["", "sim", "nao"], ""),
    estoque: pick(params.get("estoque"), ["", "com", "baixo", "sem"], ""),
    ordem: pick(
      params.get("ordem"),
      ["recentes", "antigos", "nome", "nome-desc", "menor-preco", "maior-preco"],
      "recentes",
    ),
    ver: pick(params.get("ver"), ["tabela", "cartoes"], "tabela"),
    p: Math.max(1, Number.parseInt(params.get("p") ?? "1", 10) || 1),
  };
}

/** Só o que difere do padrão vai para o endereço. */
export function writeFilters(filters: Filters): string {
  const params = new URLSearchParams();
  for (const key of Object.keys(DEFAULT_FILTERS) as (keyof Filters)[]) {
    if (filters[key] !== DEFAULT_FILTERS[key]) params.set(key, String(filters[key]));
  }
  return params.toString();
}

const fold = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

const byName = new Intl.Collator("pt-BR", { numeric: true, sensitivity: "base" });

export function applyFilters(products: Product[], filters: Filters): Product[] {
  const words = fold(filters.q).split(/\s+/).filter(Boolean);
  const found = products.filter((product) => {
    if (words.length > 0) {
      const text = fold(`${product.name} ${product.slug}`);
      if (!words.every((word) => text.includes(word))) return false;
    }
    if (filters.categoria && product.categoryId !== filters.categoria) return false;
    if (filters.situacao && (product.active !== false) !== (filters.situacao === "ativo")) return false;
    if (filters.atacado && (product.wholesaleEnabled !== false) !== (filters.atacado === "sim")) {
      return false;
    }
    if (filters.estoque) {
      const free = freeUnits(product);
      if (filters.estoque === "sem" && free > 0) return false;
      if (filters.estoque === "com" && free === 0) return false;
      if (filters.estoque === "baixo" && (free === 0 || free > LOW_STOCK)) return false;
    }
    return true;
  });
  // A API já entrega do mais recente para o mais antigo.
  switch (filters.ordem) {
    case "antigos":
      return found.reverse();
    case "nome":
      return found.sort((a, b) => byName.compare(a.name, b.name));
    case "nome-desc":
      return found.sort((a, b) => byName.compare(b.name, a.name));
    case "menor-preco":
      return found.sort((a, b) => priceRange(a).min - priceRange(b).min);
    case "maior-preco":
      return found.sort((a, b) => priceRange(b).max - priceRange(a).max);
    default:
      return found;
  }
}
