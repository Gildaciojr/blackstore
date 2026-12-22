/** Formato da home e das categorias, conferido antes de ser desenhado no servidor. */
import { isImageUrl, parseProduct, type Product } from "@/lib/parseProduct";

export type Category = { id: string; name: string; slug: string };

export type HeroSlideApi = {
  id: string;
  position: number;
  product: Product;
  hero: {
    type?: "COLLECTION" | "PRODUCT" | "PROMO" | null;
    image?: string | null;
    focus?: string | null;
    focusDesktop?: string | null;
    title1?: string | null;
    title2?: string | null;
    subtitle?: string | null;
    cta1?: string | null;
    cta2?: string | null;
  };
};

export type HomeSectionItem = { id: string; position: number; product: Product };

export type LookbookItem = {
  id: string;
  position: number;
  type: "TOP" | "BOTTOM";
  label?: string | null;
  top?: string | null;
  left?: string | null;
  fabric?: string | null;
  active: boolean;
  product: Product;
};

export type WeeklyBestSellerItem = {
  id: string;
  position: number;
  productId: string;
  product: Product;
};

export type HomeResponse = {
  hero: HeroSlideApi[];
  launches: HomeSectionItem[];
  promotions: HomeSectionItem[];
  lookbook: LookbookItem[];
  bestSellers: WeeklyBestSellerItem[];
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export function parseCategories(value: unknown): Category[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item: unknown) =>
    isRecord(item) &&
    typeof item.id === "string" &&
    typeof item.name === "string" &&
    typeof item.slug === "string"
      ? [{ id: item.id, name: item.name, slug: item.slug }]
      : [],
  );
}

const text = (value: unknown) => (typeof value === "string" ? value : undefined);

/**
 * Campo fora do formato é descartado e a tela usa o valor padrão. O slide continua,
 * porque o produto dele é válido.
 */
function parseHeroFields(value: unknown): HeroSlideApi["hero"] {
  const hero = isRecord(value) ? value : {};
  const type = hero.type;

  return {
    type: type === "COLLECTION" || type === "PRODUCT" || type === "PROMO" ? type : undefined,
    image: isImageUrl(hero.image) ? hero.image : undefined,
    focus: text(hero.focus),
    focusDesktop: text(hero.focusDesktop),
    title1: text(hero.title1),
    title2: text(hero.title2),
    subtitle: text(hero.subtitle),
    cta1: text(hero.cta1),
    cta2: text(hero.cta2),
  };
}

/** Itens com produto malformado saem da lista; o restante da página continua. */
function parseItems<T>(
  value: unknown,
  extra: (item: Record<string, unknown>) => Partial<T> | null,
): T[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item: unknown) => {
    if (!isRecord(item) || typeof item.id !== "string") return [];
    const fields = extra(item);
    const product = parseProduct(item.product);
    if (!fields || !product) return [];
    const position = typeof item.position === "number" ? item.position : 0;
    return [{ ...fields, id: item.id, position, product } as T];
  });
}

export function parseHome(value: unknown): HomeResponse | null {
  if (!isRecord(value)) return null;
  const plain = () => ({});

  return {
    hero: parseItems<HeroSlideApi>(value.hero, (item) =>
      isRecord(item.hero) ? { hero: parseHeroFields(item.hero) } : null,
    ),
    launches: parseItems<HomeSectionItem>(value.launches, plain),
    promotions: parseItems<HomeSectionItem>(value.promotions, plain),
    lookbook: parseItems<LookbookItem>(value.lookbook, (item) =>
      item.type === "TOP" || item.type === "BOTTOM"
        ? {
            type: item.type,
            label: text(item.label),
            top: text(item.top),
            left: text(item.left),
            fabric: text(item.fabric),
            active: item.active !== false,
          }
        : null,
    ),
    bestSellers: parseItems<WeeklyBestSellerItem>(value.bestSellers, (item) => ({
      productId: text(item.productId) ?? "",
    })),
  };
}

export function parseBestSellerIds(value: unknown): string[] {
  if (!isRecord(value) || !Array.isArray(value.bestSellers)) return [];
  return value.bestSellers.flatMap((item: unknown) =>
    isRecord(item) && typeof item.productId === "string" ? [item.productId] : [],
  );
}
