"use client";

import { Heart } from "lucide-react";
import { useState } from "react";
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
  // O pulo do coração é resposta ao toque; os já salvos não se mexem ao abrir a página.
  const [touched, setTouched] = useState(false);
  const toggle = useFavorites((state) => state.toggle);

  return (
    <button
      type="button"
      aria-pressed={saved}
      aria-label={`Favoritar ${product.name}`}
      onClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
        setTouched(true);
        toggle(product);
      }}
      className={`flex h-11 w-11 items-center justify-center rounded-full border border-white/20 bg-black/55 text-white backdrop-blur-md transition-[color,border-color,transform] duration-200 active:scale-90 hover:border-[var(--gold)] hover:text-[var(--gold)] ${className}`}
    >
      <Heart
        size={17}
        className={`transition-colors duration-200 ${touched && saved ? "bs-pop" : ""} ${
          saved ? "fill-[var(--gold)] text-[var(--gold)]" : ""
        }`}
      />
    </button>
  );
}
