"use client";

import { create } from "zustand";
import { readSavedProducts, writeSavedProducts, type SavedProduct } from "@/lib/productStorage";

/**
 * Favoritos ficam só neste navegador, uma lista por conta e outra para quem não
 * entrou. Não há sincronização entre aparelhos.
 */
const GUEST_KEY = "bs_favorites:guest";
export const favoritesKey = (customerId: string | null) =>
  customerId ? `bs_favorites:${customerId}` : GUEST_KEY;

type FavoritesState = {
  owner: string | null;
  items: SavedProduct[];
  /** Lê a lista de quem está na sessão. Ao entrar, a do visitante vai junto. */
  load: (customerId: string | null) => void;
  toggle: (product: SavedProduct) => boolean;
  remove: (id: string) => void;
};

export const useFavorites = create<FavoritesState>((set, get) => ({
  owner: null,
  items: [],

  load: (customerId) => {
    let items = readSavedProducts(favoritesKey(customerId));

    if (customerId) {
      const guest = readSavedProducts(GUEST_KEY);
      if (guest.length > 0) {
        items = [...items, ...guest.filter((entry) => !items.some((item) => item.id === entry.id))];
        writeSavedProducts(favoritesKey(customerId), items);
        writeSavedProducts(GUEST_KEY, []);
      }
    }

    set({ owner: customerId, items });
  },

  toggle: (product) => {
    const key = favoritesKey(get().owner);
    // Parte do que está gravado, para não desfazer o que outra aba salvou.
    const current = readSavedProducts(key);
    const saved = !current.some((item) => item.id === product.id);
    const items = saved ? [product, ...current] : current.filter((item) => item.id !== product.id);

    writeSavedProducts(key, items);
    set({ items });
    return saved;
  },

  remove: (id) => {
    const key = favoritesKey(get().owner);
    const items = readSavedProducts(key).filter((item) => item.id !== id);
    writeSavedProducts(key, items);
    set({ items });
  },
}));
