export type ProductMedia = {
  url: string;
};

export type ProductVariant = {
  id?: string;
  size: "PP" | "P" | "M" | "G" | "GG";
  stock: number;
  reservedStock?: number;
  /** Preço próprio do tamanho, em centavos; nulo usa o preço do produto. */
  priceCents?: number | null;
  active?: boolean;
};

export type Product = {
  id: string;
  name: string;
  slug: string;
  description?: string | null;
  price: number;
  oldPrice?: number | null;
  stock: number;
  reservedStock?: number;
  image: string;
  categoryId: string;
  active?: boolean;
  wholesaleEnabled?: boolean;

  createdAt?: string;
  category?: Category | null;

  medias?: ProductMedia[];
  variants?: ProductVariant[];
};

export type Category = {
  id: string;
  name: string;
  slug: string;
};
