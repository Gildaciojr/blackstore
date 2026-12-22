"use client";

import { create } from "zustand";

export type ToastKind = "success" | "error" | "info";

export type Toast = {
  id: number;
  kind: ToastKind;
  message: string;
  action?: { label: string; href: string };
};

type ToastState = {
  toasts: Toast[];
  push: (toast: Omit<Toast, "id">) => void;
  dismiss: (id: number) => void;
};

let nextId = 0;

export const useToast = create<ToastState>((set, get) => ({
  toasts: [],
  push: (toast) => {
    nextId += 1;
    const id = nextId;
    // Mensagens repetidas não se empilham.
    const others = get().toasts.filter((item) => item.message !== toast.message);
    set({ toasts: [...others.slice(-2), { ...toast, id }] });
    setTimeout(() => get().dismiss(id), toast.kind === "error" ? 9000 : 5000);
  },
  dismiss: (id) => set({ toasts: get().toasts.filter((item) => item.id !== id) }),
}));

export const notify = {
  success: (message: string, action?: Toast["action"]) =>
    useToast.getState().push({ kind: "success", message, action }),
  error: (message: string) => useToast.getState().push({ kind: "error", message }),
  info: (message: string) => useToast.getState().push({ kind: "info", message }),
};

export function errorMessage(error: unknown, fallback: string) {
  return error instanceof Error && error.message ? error.message : fallback;
}
