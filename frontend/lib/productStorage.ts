/** Retrato de um produto guardado no navegador (favoritos e vistos há pouco). */
export type SavedProduct = {
  id: string;
  slug: string;
  name: string;
  price: number;
  image: string;
};

export function isSavedProduct(value: unknown): value is SavedProduct {
  if (typeof value !== "object" || value === null) return false;
  const item = value as Record<string, unknown>;
  return (
    typeof item.id === "string" &&
    typeof item.slug === "string" &&
    typeof item.name === "string" &&
    typeof item.price === "number" &&
    Number.isFinite(item.price) &&
    typeof item.image === "string"
  );
}

export function readSavedProducts(key: string): SavedProduct[] {
  if (typeof window === "undefined") return [];
  try {
    const data: unknown = JSON.parse(localStorage.getItem(key) ?? "[]");
    return Array.isArray(data) ? data.filter(isSavedProduct) : [];
  } catch {
    return [];
  }
}

export function writeSavedProducts(key: string, items: SavedProduct[]) {
  try {
    if (items.length === 0) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(items));
  } catch {
    // Armazenamento cheio ou bloqueado: a lista vale só enquanto a página existir.
  }
}
