import { moneyInput, parseMoney } from "@/lib/money";
import { stockChanges } from "./stock";
import type { Product, ProductVariant } from "./types/types";

export type Size = ProductVariant["size"];
export const SIZES: Size[] = ["PP", "P", "M", "G", "GG"];

const MAX_STOCK = 100_000_000;
const MAX_PRICE = 1_000_000;

/** Um tamanho como está nos campos. Preço vazio acompanha o preço-base. */
export type SizeDraft = { price: string; stock: string; active: boolean };

export type ProductDraft = {
  name: string;
  slug: string;
  description: string;
  categoryId: string;
  price: string;
  oldPrice: string;
  /** Usado somente por produtos sem grade. */
  stock: string;
  active: boolean;
  wholesaleEnabled: boolean;
  images: string[];
  singleSize: boolean;
  sizes: Partial<Record<Size, SizeDraft>>;
};

export type DraftErrors = Record<string, string>;

export const EMPTY_SIZE: SizeDraft = { price: "", stock: "0", active: true };

export const fullGrid = (): ProductDraft["sizes"] =>
  Object.fromEntries(SIZES.map((size) => [size, { ...EMPTY_SIZE }]));

export function generateSlug(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/\s+/g, "-")
    .replace(/[^\w-]+/g, "")
    .replace(/--+/g, "-");
}

export const sizesOf = (draft: ProductDraft) => SIZES.filter((size) => draft.sizes[size]);

/** Fotos do produto, sempre com a principal na frente. */
export function imagesOf(product: Product): string[] {
  const medias = (product.medias ?? []).map((media) => media.url);
  return [...new Set([product.image, ...medias])].filter(Boolean);
}

export function emptyDraft(): ProductDraft {
  return {
    name: "",
    slug: "",
    description: "",
    categoryId: "",
    price: "",
    oldPrice: "",
    stock: "0",
    active: true,
    wholesaleEnabled: true,
    images: [],
    singleSize: false,
    sizes: fullGrid(),
  };
}

export function draftFrom(product: Product): ProductDraft {
  return {
    name: product.name,
    slug: product.slug,
    description: product.description ?? "",
    categoryId: product.categoryId ?? "",
    price: moneyInput(product.price),
    oldPrice: product.oldPrice ? moneyInput(product.oldPrice) : "",
    stock: String(product.stock),
    active: product.active !== false,
    wholesaleEnabled: product.wholesaleEnabled !== false,
    images: imagesOf(product),
    singleSize: (product.variants ?? []).length === 0,
    sizes: Object.fromEntries(
      (product.variants ?? []).map((variant) => [
        variant.size,
        {
          price: variant.priceCents ? moneyInput(variant.priceCents / 100) : "",
          stock: String(variant.stock),
          active: variant.active !== false,
        },
      ]),
    ),
  };
}

export const isDirty = (draft: ProductDraft, base: ProductDraft) =>
  JSON.stringify(ordered(draft)) !== JSON.stringify(ordered(base));

const ordered = (draft: ProductDraft) => ({
  ...draft,
  sizes: SIZES.map((size) => draft.sizes[size] ?? null),
});

/** Valor em reais do campo; `NaN` enquanto o texto não for um preço. */
export function priceOf(text: string): number {
  const value = parseMoney(text);
  return typeof value === "number" && value > 0 ? value : Number.NaN;
}

const stockOf = (text: string) => (/^\d+$/.test(text.trim()) ? Number(text) : Number.NaN);

function stockError(text: string, reserved: number, before: number | undefined): string | null {
  const units = stockOf(text);
  if (Number.isNaN(units)) return "Informe um número inteiro.";
  if (units > MAX_STOCK) return "Quantidade acima do limite.";
  if (units !== before && units < reserved) return `Há ${reserved} reservada(s).`;
  return null;
}

/** Mensagens por campo. A API confere tudo de novo ao salvar. */
export function validate(draft: ProductDraft, saved: Product | null): DraftErrors {
  const errors: DraftErrors = {};
  if (!draft.name.trim()) errors.name = "Informe o nome do produto.";
  if (!draft.categoryId) errors.categoryId = "Escolha uma categoria.";
  if (draft.images.length === 0) errors.images = "Envie ao menos uma foto.";

  const price = parseMoney(draft.price);
  if (typeof price !== "number" || price <= 0) errors.price = "Informe um preço, por exemplo 129,90.";
  else if (price > MAX_PRICE) errors.price = "Preço acima do limite.";
  const oldPrice = parseMoney(draft.oldPrice);
  if (oldPrice === null) errors.oldPrice = "Use o formato 129,90 ou deixe em branco.";

  const sizes = sizesOf(draft);
  if (sizes.length === 0) {
    const problem = stockError(draft.stock, saved?.reservedStock ?? 0, saved?.stock);
    if (problem) errors.stock = problem;
  }
  for (const size of sizes) {
    const value = draft.sizes[size] ?? EMPTY_SIZE;
    const own = parseMoney(value.price);
    if (own === null || (typeof own === "number" && own <= 0)) {
      errors[`price-${size}`] = "Use o formato 129,90 ou deixe em branco.";
    } else if (typeof own === "number" && own > MAX_PRICE) {
      errors[`price-${size}`] = "Preço acima do limite.";
    }
    const before = saved?.variants?.find((variant) => variant.size === size);
    const problem = stockError(value.stock, before?.reservedStock ?? 0, before?.stock);
    if (problem) errors[`stock-${size}`] = problem;
  }
  return errors;
}

/**
 * Somente os tamanhos que o administrador mudou, com o valor lido para a API recusar uma
 * tela antiga. Preço vazio volta ao preço-base.
 */
function sizeSettings(draft: ProductDraft, saved: ProductVariant[]) {
  const changed = sizesOf(draft).flatMap((size) => {
    const value = draft.sizes[size] ?? EMPTY_SIZE;
    const typed = parseMoney(value.price);
    if (typed === null) throw new Error(`Preço inválido no tamanho ${size}.`);
    const price = typed === "empty" ? null : typed;
    const variant = saved.find((item) => item.size === size);
    const before = {
      price: variant?.priceCents ? variant.priceCents / 100 : null,
      active: variant?.active !== false,
    };
    if (price === before.price && value.active === before.active) return [];
    return [
      {
        size,
        price,
        active: value.active,
        expectedPrice: before.price,
        expectedActive: before.active,
      },
    ];
  });
  return changed.length > 0 ? changed : undefined;
}

function requirePrice(draft: ProductDraft): number {
  const price = priceOf(draft.price);
  if (Number.isNaN(price)) throw new Error("Preço inválido. Use o formato 129,90.");
  return price;
}

/** Cadastro. Mesmo contrato de sempre: a API completa a grade de PP a GG. */
export function createPayload(draft: ProductDraft) {
  const all = sizesOf(draft).map((size) => ({
    size,
    stock: Number(draft.sizes[size]?.stock ?? 0),
  }));
  // Tamanhos sem estoque são criados pela API como sob encomenda.
  const stocked = all.filter((variant) => variant.stock > 0);
  const variants = stocked.length > 0 ? stocked : all;
  const oldPrice = parseMoney(draft.oldPrice);
  return {
    name: draft.name.trim(),
    slug: draft.slug || generateSlug(draft.name),
    description: draft.description || undefined,
    price: requirePrice(draft),
    oldPrice: typeof oldPrice === "number" && oldPrice > 0 ? oldPrice : undefined,
    singleSize: all.length === 0 ? true : undefined,
    image: draft.images[0],
    stock:
      all.length > 0
        ? all.reduce((sum, variant) => sum + variant.stock, 0)
        : Number(draft.stock),
    variants: all.length > 0 ? variants : undefined,
    categoryId: draft.categoryId,
    active: draft.active,
    wholesaleEnabled: draft.wholesaleEnabled,
    variantSettings: sizeSettings(draft, []),
    medias: draft.images,
  };
}

/**
 * Edição: vai só o que mudou, com o valor lido ao abrir. Mudar o preço não toca no
 * estoque, e salvar uma tela antiga não regrava campos que ninguém editou.
 */
export function updatePayload(draft: ProductDraft, saved: Product) {
  const before = draftFrom(saved);
  const price = requirePrice(draft);
  const typedOld = parseMoney(draft.oldPrice);
  const oldPrice = typeof typedOld === "number" && typedOld > 0 ? typedOld : null;
  const photos = draft.images.join("\n") !== before.images.join("\n");
  const variants = sizesOf(draft).map((size) => ({
    size,
    stock: Number(draft.sizes[size]?.stock ?? 0),
  }));

  const slug = draft.slug || saved.slug;
  const renamed = draft.name.trim() !== saved.name;

  return {
    // Vai junto com o nome, senão a API recalcularia o endereço. Fora isso, uma tela antiga
    // não regrava o endereço que outra pessoa mudou.
    ...(renamed || slug !== saved.slug ? { slug } : {}),
    ...(draft.name.trim() !== saved.name ? { name: draft.name.trim() } : {}),
    ...(draft.description !== before.description ? { description: draft.description } : {}),
    ...(draft.categoryId !== before.categoryId ? { categoryId: draft.categoryId } : {}),
    ...(price !== saved.price ? { price, expectedPrice: saved.price } : {}),
    ...(oldPrice !== (saved.oldPrice || null)
      ? { oldPrice, expectedOldPrice: saved.oldPrice ?? null }
      : {}),
    ...(draft.active !== before.active
      ? { active: draft.active, expectedActive: before.active }
      : {}),
    ...(draft.wholesaleEnabled !== before.wholesaleEnabled
      ? {
          wholesaleEnabled: draft.wholesaleEnabled,
          expectedWholesaleEnabled: before.wholesaleEnabled,
        }
      : {}),
    ...(photos ? { image: draft.images[0], medias: draft.images } : {}),
    ...stockChanges(
      {
        stock: saved.stock,
        variants: (saved.variants ?? []).map(({ size, stock }) => ({ size, stock })),
      },
      Number(draft.stock),
      variants,
    ),
    variantSettings: sizeSettings(draft, saved.variants ?? []),
  };
}
