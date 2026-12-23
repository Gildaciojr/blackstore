"use client";

import { useEffect, useState } from "react";
import ProductRail from "@/components/product/ProductRail";
import RecentlyViewed from "@/components/product/RecentlyViewed";
import { useNearViewport } from "@/hooks/useNearViewport";
import { fetchCatalog } from "@/lib/liveCatalog";
import type { Product } from "@/lib/parseProduct";

/**
 * Relacionados da mesma categoria e vistos recentemente. O catálogo só é consultado
 * quando o cliente chega perto desta parte da página.
 */
export default function ProductSuggestions({ product }: { product: Product }) {
  const [anchor, near] = useNearViewport<HTMLDivElement>();
  const [catalog, setCatalog] = useState<Product[] | null>(null);

  useEffect(() => {
    if (!near) return;
    let active = true;
    fetchCatalog()
      .then((products) => {
        if (active) setCatalog(products);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [near]);

  const related = (catalog ?? [])
    .filter((item) => item.id !== product.id && item.categoryId === product.categoryId)
    .slice(0, 8);

  return (
    <div ref={anchor} className="relative z-10 mx-auto max-w-7xl px-4 sm:px-6 md:px-8">
      <ProductRail title="Você também pode gostar" products={related} />
      <RecentlyViewed currentId={product.id} catalog={catalog} />
    </div>
  );
}
