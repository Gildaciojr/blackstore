"use client";

import Link from "next/link";
import Thumb from "@/components/ui/Thumb";
import { freeUnits, LOW_STOCK } from "../products/catalog";
import type { Product } from "../products/types/types";

export type PendingItem = {
  size?: string | null;
  pending: number;
  product: { id: string; name: string; image: string };
};

/** O que precisa chegar do fornecedor e como está o estoque livre. */
export default function StockOverviewPanel({
  products,
  pending,
}: {
  products: Product[];
  pending: PendingItem[] | undefined;
}) {
  const groups = new Map<string, { name: string; image: string; size: string; total: number }>();
  for (const item of pending ?? []) {
    const key = `${item.product.id}|${item.size ?? ""}`;
    const group = groups.get(key) ?? {
      name: item.product.name,
      image: item.product.image,
      size: item.size ?? "",
      total: 0,
    };
    group.total += item.pending;
    groups.set(key, group);
  }
  const top = [...groups.entries()].sort((a, b) => b[1].total - a[1].total).slice(0, 5);

  const active = products.filter((product) => product.active !== false);
  const none = active.filter((product) => freeUnits(product) === 0).length;
  const low = active.filter((product) => {
    const free = freeUnits(product);
    return free > 0 && free <= LOW_STOCK;
  }).length;

  return (
    <section aria-label="Estoque e fornecimento" className="card overflow-hidden">
      <div className="flex items-center justify-between gap-3 px-4 pt-4 sm:px-6 sm:pt-5">
        <h2 className="section-title">Peças a encomendar</h2>
        <Link href="/dashboard/supply" className="btn btn-quiet -mr-3 !text-[var(--gold)]">
          Fornecimento
        </Link>
      </div>
      {top.length === 0 ? (
        <p className="px-4 pb-4 pt-2 text-sm text-[var(--muted2)] sm:px-6">
          {pending ? "Nenhuma peça vendida está pendente." : "Sem leitura do fornecimento agora."}
        </p>
      ) : (
        <ul className="mt-2 divide-y divide-[var(--line)] border-t border-[var(--line)]">
          {top.map(([key, group]) => (
            <li key={key} className="flex items-center gap-3 px-4 py-2.5 sm:px-6">
              <Thumb src={group.image} size={96} className="h-11 w-10" />
              <span className="min-w-0 flex-1 truncate text-sm">{group.name}</span>
              <span className="text-sm text-[var(--muted2)]">{group.size || "Único"}</span>
              <span className="w-8 text-right text-sm font-semibold tabular-nums text-amber-300">
                {group.total}
              </span>
            </li>
          ))}
        </ul>
      )}
      <div className="grid grid-cols-2 border-t border-[var(--line)] text-sm">
        <Link
          href="/dashboard/products?situacao=ativo&estoque=baixo"
          className="px-4 py-3.5 transition-colors hover:bg-white/[.03] sm:px-6"
        >
          <strong className="tabular-nums">{low}</strong>{" "}
          <span className="text-[var(--muted)]">com estoque baixo</span>
        </Link>
        <Link
          href="/dashboard/products?situacao=ativo&estoque=sem"
          className="border-l border-[var(--line)] px-4 py-3.5 transition-colors hover:bg-white/[.03] sm:px-6"
        >
          <strong className="tabular-nums">{none}</strong>{" "}
          <span className="text-[var(--muted)]">sem estoque livre</span>
        </Link>
      </div>
    </section>
  );
}
