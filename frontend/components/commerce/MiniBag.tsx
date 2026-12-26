"use client";

import Link from "next/link";
import { ShoppingBag } from "lucide-react";
import { brl } from "@/lib/commerce";
import { useCart } from "@/store/cart";

/** Resumo flutuante da sacola real, com acesso direto a ela. */
export default function MiniBag() {
  // As somas partem de `items`: assim a primeira pintura no navegador é igual à do servidor.
  const items = useCart((state) => state.items);
  const pieces = items.reduce((sum, item) => sum + item.quantity, 0);
  const value = Number(items.reduce((sum, item) => sum + item.price * item.quantity, 0).toFixed(2));

  if (pieces === 0) return null;

  return (
    <div
      data-buybar
      data-minibag
      className="pointer-events-none fixed inset-x-0 bottom-0 z-40 flex justify-center px-3 pb-safe"
    >
      <Link
        href="/cart"
        className="pointer-events-auto flex min-h-12 w-full max-w-sm items-center justify-between gap-3 rounded-full border border-[var(--gold)]/60 bg-black/95 px-5 text-sm transition-transform duration-150 active:scale-[0.98] shadow-[0_10px_30px_rgba(0,0,0,0.7)]"
      >
        <span className="flex items-center gap-2">
          <ShoppingBag size={16} aria-hidden className="text-[var(--gold)]" />
          <span key={pieces} className="bs-pop inline-block">
            {pieces}
          </span>{" "}
          {pieces === 1 ? "peça" : "peças"}
          <span aria-hidden className="text-white/40">
            |
          </span>
          <strong className="text-[var(--gold)]">{brl(value)}</strong>
        </span>
        <span className="text-[11px] uppercase tracking-[0.14em] text-white/80">Ver sacola</span>
      </Link>
    </div>
  );
}
