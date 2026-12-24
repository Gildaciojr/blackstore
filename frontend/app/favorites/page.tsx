"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import ProductCard from "@/components/ui/ProductCard";
import { useFavorites } from "@/store/favorites";
import { useAuth } from "@/store/auth";
import { apiFetch } from "@/lib/api";
import { parseProduct, type Product } from "@/lib/parseProduct";

export default function FavoritesPage() {
  const items = useFavorites((state) => state.items);
  const remove = useFavorites((state) => state.remove);
  const ready = useAuth((state) => state.ready);
  // `null` enquanto carrega ou se falhar: os favoritos aparecem assim mesmo.
  const [catalog, setCatalog] = useState<Product[] | null>(null);

  useEffect(() => {
    let active = true;
    apiFetch<unknown>("/products")
      .then((data) => {
        if (active && Array.isArray(data)) {
          setCatalog(data.flatMap((item: unknown) => parseProduct(item) ?? []));
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  return (
    <section className="mx-auto w-full max-w-[1500px] px-4 pb-24 pt-4 md:px-8 md:pt-8">
      <h1 className="text-3xl font-light md:text-4xl">
        <span className="bs-title">Favoritos</span>
      </h1>
      <p className="mt-2 text-sm text-white/65">
        Guardados só neste navegador. Eles não passam para outros aparelhos.
      </p>

      {ready && items.length === 0 && (
        <div className="py-16 text-center">
          <p className="text-sm text-white/70">Você ainda não favoritou nenhuma peça.</p>
          <Link href="/catalog" className="bs-btn bs-btn-primary mt-6">
            Explorar catálogo
          </Link>
        </div>
      )}

      <h2 className="sr-only">Produtos favoritos</h2>
      <ul className="mt-6 grid grid-cols-2 gap-x-3 gap-y-8 md:grid-cols-3 md:gap-x-6 lg:grid-cols-4 xl:grid-cols-5">
        {items.map((saved) => {
          const product = catalog?.find((item) => item.id === saved.id);
          if (catalog && !product) {
            return (
              <li key={saved.id} className="rounded-2xl border border-white/10 p-4 text-sm">
                <p className="break-words">{saved.name}</p>
                <p className="mt-1 text-white/60">Não está mais no catálogo.</p>
                <button type="button" onClick={() => remove(saved.id)} className="mt-3 min-h-11 underline">
                  Remover
                </button>
              </li>
            );
          }

          return (
            <li key={saved.id}>
              <ProductCard
                id={saved.id}
                slug={product?.slug ?? saved.slug}
                image={product?.image ?? saved.image}
                images={product?.medias?.map((media) => media.url)}
                name={product?.name ?? saved.name}
                price={product?.price ?? saved.price}
                oldPrice={product?.oldPrice ?? undefined}
                stock={product?.stock}
                maxQuantity={product?.maxQuantity}
                variants={product?.variants}
              />
            </li>
          );
        })}
      </ul>
    </section>
  );
}
