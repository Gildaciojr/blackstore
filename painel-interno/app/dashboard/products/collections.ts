import type { Product } from "./types/types";

export const COLLECTIONS = "/admin/collections";
export const COLLECTIONS_PATH = "/dashboard/products/collections";

/** Divisão comercial da loja. A escolha dos produtos não altera nada neles. */
export type Collection = {
  id: string;
  name: string;
  slug: string;
  /** Aumenta a cada gravação: a API recusa quem partiu de uma leitura antiga. */
  version: number;
  productIds: string[];
};

export const sameIds = (a: string[], b: string[]) =>
  a.length === b.length && new Set([...a, ...b]).size === a.length;

/** Coleções em que o produto aparece. */
export const membership = (collections: Collection[], productId: string | undefined) =>
  productId === undefined
    ? []
    : collections.filter((item) => item.productIds.includes(productId)).map((item) => item.id);

/** Produtos da coleção, na ordem em que aparecem no catálogo. */
export function productsOf(collection: Collection, products: Product[]) {
  const ids = new Set(collection.productIds);
  return products.filter((product) => ids.has(product.id));
}

/** Refaz sobre a seleção atual as mudanças que partiram de uma leitura antiga. */
export function rebase(current: string[], base: string[], edited: string[]) {
  const before = new Set(base);
  const after = new Set(edited);
  return [
    ...current.filter((id) => after.has(id) || !before.has(id)),
    ...edited.filter((id) => !before.has(id) && !current.includes(id)),
  ];
}
