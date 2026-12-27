/** Filtros e ordenação do catálogo, refletidos no endereço da página. */
import { findCollection } from "@/lib/collections";

export type CatalogSort = "relevancia" | "menor-preco" | "maior-preco" | "novidades";

export type CatalogFilters = {
  query: string;
  category: string;
  /** Endereço da coleção comercial escolhida; vazio mostra todas as peças. */
  collection: string;
  size: string;
  price: string;
  sort: CatalogSort;
  onlyAvailable: boolean;
  bestSellers: boolean;
};

export type CatalogItem = {
  id: string;
  name: string;
  description?: string | null;
  price: number;
  stock: number;
  categoryId: string;
  createdAt?: string;
  collections?: string[];
  variants?: { size: string; stock: number }[];
};

export const SIZES = ["PP", "P", "M", "G", "GG"] as const;

export const PRICE_RANGES: { value: string; label: string; min: number; max: number }[] = [
  { value: "ate-100", label: "Até R$ 100", min: 0, max: 100 },
  { value: "100-200", label: "R$ 100 a R$ 200", min: 100, max: 200 },
  { value: "acima-200", label: "Acima de R$ 200", min: 200, max: Number.POSITIVE_INFINITY },
];

export const SORTS: { value: CatalogSort; label: string }[] = [
  { value: "relevancia", label: "Relevância" },
  { value: "novidades", label: "Novidades" },
  { value: "menor-preco", label: "Menor preço" },
  { value: "maior-preco", label: "Maior preço" },
];

/** Busca sem diferenciar acentos nem maiúsculas. */
export function normalizeText(value: string) {
  return value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .trim();
}

export function availableUnits(item: CatalogItem) {
  return item.variants && item.variants.length > 0
    ? item.variants.reduce((total, variant) => total + Math.max(0, variant.stock), 0)
    : item.stock;
}

export function parseFilters(
  params: URLSearchParams,
  categories: { slug: string; name: string }[],
): CatalogFilters {
  // Links do rodapé: ?filter=mais-vendidos, ?filter=fitness, ?filter=vestidos.
  const footer = params.get("filter") ?? "";
  const bestSellers = footer === "mais-vendidos";
  const fromFooter = categories.find((category) => {
    const wanted = normalizeText(footer);
    return (
      wanted !== "" &&
      (normalizeText(category.slug).includes(wanted) || normalizeText(category.name).includes(wanted))
    );
  });
  const sort = params.get("ordem");

  return {
    query: params.get("q") ?? "",
    category: params.get("categoria") ?? fromFooter?.slug ?? "all",
    // Coleção desconhecida no endereço não esconde o catálogo.
    collection: findCollection(params.get("colecao"))?.slug ?? "",
    size: params.get("tamanho") ?? "",
    price: params.get("preco") ?? "",
    sort: SORTS.some((option) => option.value === sort) ? (sort as CatalogSort) : "relevancia",
    onlyAvailable: params.get("disponivel") === "1",
    bestSellers,
  };
}

export function toSearch(filters: CatalogFilters) {
  const params = new URLSearchParams();
  if (filters.query) params.set("q", filters.query);
  if (filters.bestSellers) params.set("filter", "mais-vendidos");
  if (filters.category !== "all") params.set("categoria", filters.category);
  if (filters.collection) params.set("colecao", filters.collection);
  if (filters.size) params.set("tamanho", filters.size);
  if (filters.price) params.set("preco", filters.price);
  if (filters.sort !== "relevancia") params.set("ordem", filters.sort);
  if (filters.onlyAvailable) params.set("disponivel", "1");
  const search = params.toString();
  return search ? `?${search}` : "";
}

export function applyFilters<T extends CatalogItem>(
  items: T[],
  filters: CatalogFilters,
  categories: { id: string; slug: string }[],
  bestSellerIds: string[],
): T[] {
  const categoryId = categories.find((category) => category.slug === filters.category)?.id;
  const words = normalizeText(filters.query).split(/\s+/).filter(Boolean);
  const range = PRICE_RANGES.find((option) => option.value === filters.price);

  const matches = items.filter((item) => {
    if (filters.category !== "all" && item.categoryId !== categoryId) return false;
    if (filters.collection && !item.collections?.includes(filters.collection)) return false;
    if (filters.bestSellers && !bestSellerIds.includes(item.id)) return false;
    const text = normalizeText(`${item.name} ${item.description ?? ""}`);
    if (!words.every((word) => text.includes(word))) return false;
    if (range && (item.price < range.min || item.price > range.max)) return false;
    if (
      filters.size &&
      !item.variants?.some((variant) => variant.size === filters.size && variant.stock > 0)
    ) {
      return false;
    }
    return !filters.onlyAvailable || availableUnits(item) > 0;
  });

  if (filters.sort === "menor-preco") return [...matches].sort((a, b) => a.price - b.price);
  if (filters.sort === "maior-preco") return [...matches].sort((a, b) => b.price - a.price);
  if (filters.sort === "novidades") {
    return [...matches].sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""));
  }
  return matches;
}
