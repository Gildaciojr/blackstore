export type Media = {
  id: string;
  url: string;
};

export type Variant = {
  id: string;
  size: string;
  stock: number;
  /** Informação comercial: pode ser comprada agora. */
  available?: boolean;
  /** Limite do estoque com a venda sob encomenda desligada; `null` sem limite. */
  maxQuantity?: number | null;
  /** Preço de varejo deste tamanho; ausente vale o do produto. */
  price?: number;
  /** `null`: não é vendido no atacado. */
  wholesalePrice?: number | null;
};

export type Product = {
  id: string;
  name: string;
  slug: string;
  description?: string | null;
  price: number;
  oldPrice?: number | null;
  image: string;
  stock: number;
  available?: boolean;
  maxQuantity?: number | null;
  categoryId: string;
  createdAt: string;
  medias?: Media[];
  variants?: Variant[];
  wholesalePrice?: number | null;
  /** Vendido sob encomenda, com prazo de preparação. */
  madeToOrder?: boolean;
  /** Endereços das coleções comerciais em que a peça aparece. */
  collections?: string[];
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isText(value: unknown): value is string {
  return typeof value === "string" && value.trim() !== "";
}

function isPrice(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

function isStock(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

/**
 * Aceita caminho do próprio site ou da API e URL http(s) bem formada.
 * Um valor fora desses formatos pode fazer o next/image lançar erro.
 */
export function isImageUrl(value: unknown): value is string {
  if (!isText(value) || value !== value.trim() || value.startsWith("//")) {
    return false;
  }

  if (!value.startsWith("http") && !value.includes(":")) return true;

  try {
    const { protocol } = new URL(value);
    return protocol === "http:" || protocol === "https:";
  } catch {
    return false;
  }
}

function parseMedia(value: unknown): Media | null {
  if (!isRecord(value)) return null;

  const { id, url } = value;
  if (!isText(id) || !isImageUrl(url)) return null;

  return { id, url };
}

/** A disponibilidade explícita da API vale sobre o número de `stock`. */
function availabilityFields(data: Record<string, unknown>, stock: number) {
  const { available, maxQuantity } = data;
  if (typeof available !== "boolean") return { stock };
  const limit = isStock(maxQuantity) ? maxQuantity : null;
  return { stock: available ? (limit ?? 1) : 0, available, maxQuantity: limit };
}

function parseVariant(value: unknown): Variant | null {
  if (!isRecord(value)) return null;

  const { id, size, stock, price, wholesalePrice } = value;
  if (!isText(id) || !isText(size) || !isStock(stock)) return null;
  if (price !== undefined && !isPrice(price)) return null;

  return {
    id,
    size,
    ...availabilityFields(value, stock),
    ...(price === undefined ? {} : { price }),
    ...(isPrice(wholesalePrice) ? { wholesalePrice } : {}),
  };
}

/** Lista ausente é aceita; qualquer item inválido invalida a lista inteira. */
function parseList<T>(
  value: unknown,
  parseItem: (item: unknown) => T | null,
): T[] | null {
  if (value === undefined) return [];
  if (!Array.isArray(value)) return null;

  const items: T[] = [];

  for (const entry of value as unknown[]) {
    const item = parseItem(entry);
    if (item === null) return null;
    items.push(item);
  }

  return items;
}

/** Retorna null quando a resposta não tem a estrutura de um produto. */
export function parseProduct(value: unknown): Product | null {
  if (!isRecord(value)) return null;

  const {
    id,
    name,
    slug,
    description,
    price,
    oldPrice,
    image,
    stock,
    categoryId,
    createdAt,
  } = value;

  if (
    !isText(id) ||
    !isText(name) ||
    !isText(slug) ||
    !isText(categoryId) ||
    !isText(createdAt) ||
    !isPrice(price) ||
    !isImageUrl(image) ||
    !isStock(stock)
  ) {
    return null;
  }

  if (
    description !== undefined &&
    description !== null &&
    typeof description !== "string"
  ) {
    return null;
  }

  if (oldPrice !== undefined && oldPrice !== null && !isPrice(oldPrice)) {
    return null;
  }

  const medias = parseList(value.medias, parseMedia);
  const variants = parseList(value.variants, parseVariant);
  if (!medias || !variants) return null;

  return {
    id,
    name,
    slug,
    description,
    price,
    oldPrice,
    image,
    ...availabilityFields(value, stock),
    categoryId,
    createdAt,
    medias,
    variants,
    ...(isPrice(value.wholesalePrice) ? { wholesalePrice: value.wholesalePrice } : {}),
    ...(value.madeToOrder === true ? { madeToOrder: true } : {}),
    // Só organiza a navegação: ausente ou malformado não tira a peça do catálogo.
    ...(Array.isArray(value.collections)
      ? { collections: value.collections.filter(isText) }
      : {}),
  };
}
