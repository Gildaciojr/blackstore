"use client";

import { create } from "zustand";
import { apiFetch } from "@/lib/api";
import { parseCommerceRules, type CommerceRules } from "@/lib/commerce";

type CommerceState = {
  /** `null` enquanto a API não respondeu: a loja não anuncia atacado nem prazo. */
  rules: CommerceRules | null;
  load: () => Promise<void>;
};

let running: Promise<void> | null = null;

export const useCommerce = create<CommerceState>((set) => ({
  rules: null,
  load: () => {
    running ??= apiFetch<unknown>("/commerce")
      .then((data) => {
        const rules = parseCommerceRules(data);
        if (rules) set({ rules });
      })
      .catch(() => undefined)
      .finally(() => {
        running = null;
      });
    return running;
  },
}));
