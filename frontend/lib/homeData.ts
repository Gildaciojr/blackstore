/** Formato da home e das categorias, conferido antes de ser desenhado no servidor. */
import { parseProduct, type Product } from "@/lib/parseProduct";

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

/** Itens com produto malformado saem da lista; o restante da página continua. */
function parseItems<T>(value: unknown, extra: (item: Record<string, unknown>) => boolean): T[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item: unknown) => {
    if (!isRecord(item) || typeof item.id !== "string" || !extra(item)) return [];
    const product = parseProduct(item.product);
    return product ? [{ ...item, product } as T] : [];
  });
}

export function parseHome(value: unknown): HomeResponse | null {
  if (!isRecord(value)) return null;
  const always = () => true;

  return {
    hero: parseItems<HeroSlideApi>(value.hero, (item) => isRecord(item.hero)),
    launches: parseItems<HomeSectionItem>(value.launches, always),
    promotions: parseItems<HomeSectionItem>(value.promotions, always),
    lookbook: parseItems<LookbookItem>(
      value.lookbook,
      (item) => item.type === "TOP" || item.type === "BOTTOM",
    ),
    bestSellers: parseItems<WeeklyBestSellerItem>(value.bestSellers, always),
  };
}
