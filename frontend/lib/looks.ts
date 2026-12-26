/** Seleção dos looks da Home: cada look é um produto real e vendável do catálogo. */
import { priceRange } from "@/lib/commerce";
import type { HomeResponse } from "@/lib/homeData";
import type { Product } from "@/lib/parseProduct";

export type Look = {
  id: string;
  slug: string;
  name: string;
  image: string;
  /** Menor preço entre os tamanhos. */
  price: number;
  /** Os tamanhos têm preços diferentes: mostrar "A partir de". */
  varies: boolean;
};

/** Teto da seleção feita pelo proprietário. */
const MAX_LOOKS = 8;
/** Abaixo disso a seleção é completada com o catálogo. */
const MIN_SELECTED = 4;
/** Quantos looks o catálogo completa. */
const AUTO_LOOKS = 6;

const sellable = (product: Product) =>
  product.available !== false && !product.image.includes("placeholder");

function toLook(product: Product): Look {
  const { min, varies } = priceRange(product);
  return {
    id: product.id,
    slug: product.slug,
    name: product.name,
    image: product.image,
    price: min,
    varies,
  };
}

/**
 * Primeiro o que o proprietário cadastrou no LookBook. Se for pouco, completa com os
 * produtos mais novos do catálogo que ainda não aparecem na Home, um por nome e com
 * mais de uma foto. As demais regras só cedem quando faltam produtos.
 */
export function pickLooks(home: HomeResponse | null, catalog: Product[]): Look[] {
  const chosen = new Map<string, Product>();
  for (const item of home?.lookbook ?? []) {
    if (chosen.size < MAX_LOOKS && item.active && sellable(item.product)) {
      chosen.set(item.product.id, item.product);
    }
  }
  if (chosen.size >= MIN_SELECTED) return [...chosen.values()].map(toLook);

  const onHome = [
    ...(home?.launches ?? []),
    ...(home?.bestSellers ?? []),
    ...(home?.promotions ?? []),
  ].map((item) => item.product);
  const shown = new Set(onHome.map((product) => product.id));
  const newest = [...catalog].sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const fill = (products: Product[], accepts: (product: Product) => boolean) => {
    for (const product of products) {
      if (chosen.size >= AUTO_LOOKS) return;
      if (!chosen.has(product.id) && sellable(product) && accepts(product)) {
        chosen.set(product.id, product);
      }
    }
  };
  const newName = (product: Product) =>
    ![...chosen.values()].some((other) => other.name.trim() === product.name.trim());

  fill(
    newest,
    (product) =>
      !shown.has(product.id) && (product.medias?.length ?? 0) > 1 && newName(product),
  );
  fill(newest, newName);
  fill(newest, () => true);
  // Catálogo fora do ar: ainda há os produtos que vieram com a própria Home.
  fill(onHome, () => true);

  return [...chosen.values()].map(toLook);
}
