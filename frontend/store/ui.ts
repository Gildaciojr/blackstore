"use client";

import { create } from "zustand";

/** Qual painel sobreposto está aberto. Só um por vez. */
export type Panel = "cart" | "search" | "menu" | null;

type UiState = {
  panel: Panel;
  open: (panel: Exclude<Panel, null>) => void;
  close: () => void;
};

export const useUi = create<UiState>((set) => ({
  panel: null,
  open: (panel) => set({ panel }),
  close: () => set({ panel: null }),
}));
