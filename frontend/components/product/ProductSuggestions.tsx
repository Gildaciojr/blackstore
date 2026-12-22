"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { apiFetch } from "@/lib/api";
import { brl } from "@/lib/format";
import { parseProduct, type Product } from "@/lib/parseProduct";
import { readSavedProducts, writeSavedProducts, type SavedProduct } from "@/lib/productStorage";
import { resolveImage } from "@/lib/resolveImage";

const RECENT_KEY = "bs_recent_products";

/**
 * Relacionados da mesma categoria e vistos há pouco. O catálogo só é consultado
 * quando o cliente chega perto desta parte da página.
 */
export default function ProductSuggestions({ product }: { product: Product }) {
  const anchor = useRef<HTMLDivElement>(null);
  const [catalog, setCatalog] = useState<Product[] | null>(null);
  const [recent, setRecent] = useState<SavedProduct[]>([]);

  useEffect(() => {
    const stored = readSavedProducts(RECENT_KEY).filter((item) => item.id !== product.id);
    writeSavedProducts(
      RECENT_KEY,
      [
        {
          id: product.id,
          slug: product.slug,
          name: product.name,
          price: product.price,
          image: product.image,
        },
        ...stored,
      ].slice(0, 9),
    );
    // Lido do navegador depois de montar: o servidor não conhece esta lista.
    queueMicrotask(() => setRecent(stored));
  }, [product]);

  useEffect(() => {
    const node = anchor.current;
    if (!node) return;
    let active = true;

    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        observer.disconnect();
        apiFetch<unknown>("/products")
          .then((data) => {
            if (active && Array.isArray(data)) {
              setCatalog(data.flatMap((item: unknown) => parseProduct(item) ?? []));
            }
          })
          .catch(() => undefined);
      },
      { rootMargin: "400px" },
    );
    observer.observe(node);

    return () => {
      active = false;
      observer.disconnect();
    };
  }, []);

  const related = (catalog ?? [])
    .filter((item) => item.id !== product.id && item.categoryId === product.categoryId)
    .slice(0, 8);

  // Preço e foto atuais; o que saiu do catálogo não é mostrado.
  const viewed = catalog
    ? recent.flatMap((saved) => catalog.find((item) => item.id === saved.id) ?? []).slice(0, 8)
    : [];

  return (
    <div ref={anchor} className="relative z-10 mx-auto max-w-7xl px-4 sm:px-6 md:px-8">
      <Rail title="Você também pode gostar" products={related} />
      <Rail title="Vistos há pouco" products={viewed} />
    </div>
  );
}

function Rail({ title, products }: { title: string; products: Product[] }) {
  if (products.length === 0) return null;

  return (
    <section aria-label={title} className="border-t border-white/10 py-8">
      <h2 className="mb-4 text-lg font-light uppercase tracking-[0.2em]">{title}</h2>
      <ul className="scrollbar-hide -mx-4 flex snap-x gap-3 overflow-x-auto px-4 sm:mx-0 sm:px-0 md:gap-5">
        {products.map((item) => (
          <li key={item.id} className="w-36 shrink-0 snap-start md:w-52">
            <Link href={`/product/${item.slug}`} className="group block">
              <span className="relative block aspect-[3/4] overflow-hidden rounded-xl bg-white/5">
                <Image
                  src={resolveImage(item.image)}
                  alt=""
                  fill
                  sizes="(max-width: 768px) 144px, 208px"
                  className="object-cover transition-transform duration-500 group-hover:scale-105"
                />
              </span>
              <span className="mt-2 block line-clamp-2 text-xs text-white/85 group-hover:text-[var(--gold)]">
                {item.name}
              </span>
              <span className="block text-sm font-semibold text-[var(--gold)]">{brl(item.price)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
