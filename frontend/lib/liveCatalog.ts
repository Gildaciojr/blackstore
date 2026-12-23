import { apiFetch } from "@/lib/api";
import { parseProduct, type Product } from "@/lib/parseProduct";

/** Catálogo atual: preço, estoque e disponibilidade nunca vêm do navegador. */
export async function fetchCatalog(): Promise<Product[]> {
  const data = await apiFetch<unknown>("/products");
  return Array.isArray(data) ? data.flatMap((item: unknown) => parseProduct(item) ?? []) : [];
}

/** A API já devolve o estoque disponível, descontadas as reservas. */
export function isAvailable(product: Product) {
  return product.variants?.length
    ? product.variants.some((variant) => variant.stock > 0)
    : product.stock > 0;
}
