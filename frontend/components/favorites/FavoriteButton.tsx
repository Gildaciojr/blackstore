"use client";

import { Heart } from "lucide-react";
import { useFavorites } from "@/store/favorites";
import type { SavedProduct } from "@/lib/productStorage";

export default function FavoriteButton({
  product,
  className = "",
}: {
  product: SavedProduct;
  className?: string;
}) {
  const saved = useFavorites((state) => state.items.some((item) => item.id === product.id));
  const toggle = useFavorites((state) => state.toggle);

  return (
    <button
      type="button"
      aria-pressed={saved}
      aria-label={`Favoritar ${product.name}`}
      onClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
        toggle(product);
      }}
      className={`flex h-11 w-11 items-center justify-center rounded-full border border-white/20 bg-black/55 text-white backdrop-blur-md transition-colors hover:border-[var(--gold)] hover:text-[var(--gold)] ${className}`}
    >
      <Heart size={17} className={saved ? "fill-[var(--gold)] text-[var(--gold)]" : ""} />
    </button>
  );
}
