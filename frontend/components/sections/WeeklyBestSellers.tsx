"use client";

import ProductCard from "@/components/ui/ProductCard";

type Media = {
  id: string;
  type?: string;
  title?: string | null;
  url: string;
  productId?: string | null;
  createdAt?: string;
};

type Product = {
  id: string;
  name: string;
  slug: string;
  description?: string | null;
  price: number;
  oldPrice?: number | null;
  image: string;
  medias?: Media[];
  stock: number;
  maxQuantity?: number | null;
  categoryId: string;
  createdAt: string;
  variants?: { id: string; size: string; stock: number }[];
};

type WeeklyBestSellerItem = {
  id: string;
  position: number;
  productId: string;
  product: Product;
};

type Props = {
  items: WeeklyBestSellerItem[];
  onQuickView: (product: Product) => void;
  getCover: (product: Product) => string;
  getImages: (product: Product) => string[];
};

function availableStock(product: Product) {
  return product.variants && product.variants.length > 0
    ? product.variants.reduce((total, variant) => total + variant.stock, 0)
    : product.stock;
}

function rankLabel(position: number) {
  return String(position).padStart(2, "0");
}

export default function WeeklyBestSellers({
  items,
  onQuickView,
  getCover,
  getImages,
}: Props) {
  if (!items || items.length === 0) return null;

  const topOne = items[0];
  const others = items.slice(1, 4);

  return (
    <div className="relative">
      
      {/* GRID PRINCIPAL */}
      <div className="grid grid-cols-2 gap-x-3 gap-y-6 md:gap-x-6 lg:grid-cols-4">

        {/* TOP 1 - DESTAQUE MÁXIMO */}
        {topOne && (
          <div
            className="group relative"
          >

            {/* Badge de Posição Top 1 */}
            <div className="absolute top-3 left-3 z-20 pointer-events-none">
              <div className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--gold)] text-xs font-bold text-black">
                {rankLabel(1)}
              </div>
            </div>

            {/* Container do Card */}
            <div
              className="h-full"
            >
              <ProductCard
                id={topOne.product.id}
                slug={topOne.product.slug}
                image={getCover(topOne.product)}
                images={getImages(topOne.product)}
                name={topOne.product.name}
                price={topOne.product.price}
                oldPrice={undefined}
                stock={availableStock(topOne.product)}
                maxQuantity={topOne.product.maxQuantity}
                variants={topOne.product.variants}
                sizes="(max-width:1023px) 46vw, 360px"
                onQuickView={() => onQuickView(topOne.product)}
              />
            </div>
          </div>
        )}

        {/* OUTROS COLOCADOS (POSIÇÕES 2, 3 e 4) */}
        <div className="contents">
          {others.map((item, index) => {
            const product = item.product;
            const position = index + 2;

            return (
              <div
                key={item.id}
                className="group relative"
              >

                {/* Badge de Posição (2, 3, 4) */}
                <div className="absolute top-3 left-3 z-20 pointer-events-none">
                  <div
                    className="w-9 h-9 flex items-center justify-center rounded-full bg-black/80 backdrop-blur-md border border-white/20 text-white text-xs font-semibold shadow-md"
                  >
                    {rankLabel(position)}
                  </div>
                </div>

                {/* Container do Card */}
                <div
                  className="h-full"
                >
                  <ProductCard
                    id={product.id}
                    slug={product.slug}
                    image={getCover(product)}
                    images={getImages(product)}
                    name={product.name}
                    price={product.price}
                    oldPrice={undefined}
                    stock={availableStock(product)}
                    maxQuantity={product.maxQuantity}
                    variants={product.variants}
                    sizes="(max-width:1023px) 46vw, 360px"
                onQuickView={() => onQuickView(product)}
                  />
                </div>
              </div>
            );
          })}
        </div>

      </div>
    </div>
  );
}