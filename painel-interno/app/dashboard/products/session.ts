"use client";

import { create } from "zustand";
import type { ProductDraft } from "./draft";
import type { Product } from "./types/types";

/** Produtos marcados para a edição de preços. Vive só enquanto o painel está aberto. */
export const useSelection = create<{ ids: string[] }>(() => ({ ids: [] }));

export const setSelection = (ids: string[]) => useSelection.setState({ ids });

export const toggleSelection = (id: string) =>
  useSelection.setState(({ ids }) => ({
    ids: ids.includes(id) ? ids.filter((item) => item !== id) : [...ids, id],
  }));

/** O que foi digitado na edição rápida segue para a edição completa. */
export const handoff: { current: { saved: Product; draft: ProductDraft } | null } = {
  current: null,
};

const KEY = "bs_products_list";
export const LIST_PATH = "/dashboard/products";

type Place = { search: string; y: number; id: string | null };

/** Onde a pessoa estava na lista, para voltar ao mesmo ponto depois de editar. */
export function rememberPlace(place: Place) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(place));
  } catch {
    // Sem armazenamento, a lista abre do começo.
  }
}

export function readPlace(): Place | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Place) : null;
  } catch {
    return null;
  }
}

export function listHref(): string {
  const search = readPlace()?.search;
  return search ? `${LIST_PATH}?${search}` : LIST_PATH;
}
